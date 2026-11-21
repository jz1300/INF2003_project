// Clinical notes store (HTA 3.5): MongoDB Clinical_Notes_Collection
//
//   GET    /api/notes?nric=&q=&note_type=&author_role=&author_id=&admission_id=&limit=
//   GET    /api/notes/:id
//   POST   /api/notes
//   PATCH  /api/notes/:id        (content / admission_id only; who and what stay fixed)
//   DELETE /api/notes/:id
//
// Also exports postTriage, the POST /api/triage handler: it assigns the nurse
// to the patient (PostgreSQL patientnurses) and saves a triage note (MongoDB).
//
// Document shape = ClinicalNote in src/types/nonRelational.ts. `nric` links to
// patients.nric; `author_id` is a doctor_id or nurse_id depending on author_role.
import { Router } from 'express';
import { ObjectId } from 'mongodb';
import { pool, mongo, connectMongo } from '../db.js';

export const router = Router();

export const NOTES_COLLECTION = 'Clinical_Notes_Collection';
const notes = () => mongo.collection(NOTES_COLLECTION);

const NRIC_RE = /^[STFGM]\d{7}[A-Z]$/;
const NOTE_TYPES = ['triage', 'clinical'];
const AUTHOR_ROLES = ['doctor', 'nurse'];
const URGENCIES = ['low', 'medium', 'high', 'critical'];
const MAX_TEXT = 5000;           // characters per triage field
const MAX_CONTENT_BYTES = 20000; // whole content object, as JSON
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

// ---------------------------------------------------------------------------
// Collection setup: the database itself rejects malformed notes, even ones
// written outside this API. Keep in sync with /01-init.js (Docker MongoDB).
// ---------------------------------------------------------------------------
const notesValidator = {
  $jsonSchema: {
    bsonType: 'object',
    required: ['nric', 'author_role', 'author_id', 'note_type', 'content', 'created_at'],
    properties: {
      nric: { bsonType: 'string', pattern: NRIC_RE.source },
      admission_id: { bsonType: 'number', minimum: 1 },
      author_role: { enum: AUTHOR_ROLES },
      author_id: { bsonType: 'number', minimum: 1 },
      note_type: { enum: NOTE_TYPES },
      content: { bsonType: 'object' },
      created_at: { bsonType: 'date' },
      updated_at: { bsonType: 'date' },
    },
    // Triage notes must carry the three triage fields; clinical notes are free-form.
    oneOf: [
      {
        properties: {
          note_type: { enum: ['triage'] },
          content: {
            bsonType: 'object',
            required: ['reported_condition', 'assessed_condition', 'urgency'],
            properties: {
              reported_condition: { bsonType: 'string', minLength: 1 },
              assessed_condition: { bsonType: 'string', minLength: 1 },
              urgency: { enum: URGENCIES },
            },
          },
        },
      },
      { properties: { note_type: { enum: ['clinical'] } } },
    ],
  },
};

async function setUpNotesCollection() {
  await connectMongo();
  const options = { validator: notesValidator, validationLevel: 'strict', validationAction: 'error' };
  const exists = await mongo.listCollections({ name: NOTES_COLLECTION }, { nameOnly: true }).hasNext();
  if (exists) {
    await mongo.command({ collMod: NOTES_COLLECTION, ...options }); // update the rules in place
  } else {
    await mongo.createCollection(NOTES_COLLECTION, options);
  }
  await notes().createIndexes([
    { key: { nric: 1, created_at: -1 }, name: 'nric_newest_first' },
    { key: { author_role: 1, author_id: 1 }, name: 'by_author' },
    { key: { admission_id: 1 }, name: 'by_admission', sparse: true },
    // Keyword search: indexes every string field, including inside `content`.
    { key: { '$**': 'text' }, name: 'notes_keyword_search' },
  ]);
}

// Run the setup once, on first use. If MongoDB was down, try again next request.
let setUp = null;
export function ensureNotesCollection() {
  setUp ??= setUpNotesCollection().catch((error) => {
    setUp = null;
    throw error;
  });
  return setUp;
}

// ---------------------------------------------------------------------------
// Input checks (return a list of problems; empty = OK)
// ---------------------------------------------------------------------------
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
const isText = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= MAX_TEXT;

function toNric(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

function contentProblems(noteType, content) {
  if (!isPlainObject(content)) return ['content must be an object'];
  if (JSON.stringify(content).length > MAX_CONTENT_BYTES) return ['content is too large'];
  if (noteType === 'triage') {
    const problems = [];
    if (!isText(content.reported_condition)) problems.push('content.reported_condition is required');
    if (!isText(content.assessed_condition)) problems.push('content.assessed_condition is required');
    if (!URGENCIES.includes(content.urgency)) problems.push(`content.urgency must be one of ${URGENCIES.join(', ')}`);
    return problems;
  }
  if (Object.keys(content).length === 0) return ['content must not be empty'];
  return [];
}

/** Checks a POST /api/notes body and builds the document to insert. */
function buildNewNote(body) {
  if (!isPlainObject(body)) return { problems: ['Request body must be a JSON object'] };
  const nric = toNric(body.nric);
  const problems = [];
  if (!NRIC_RE.test(nric ?? '')) problems.push('nric must look like S1234567A');
  if (!AUTHOR_ROLES.includes(body.author_role)) problems.push(`author_role must be one of ${AUTHOR_ROLES.join(', ')}`);
  if (!isPositiveInt(body.author_id)) problems.push('author_id must be a positive integer');
  if (!NOTE_TYPES.includes(body.note_type)) problems.push(`note_type must be one of ${NOTE_TYPES.join(', ')}`);
  if (body.admission_id != null && !isPositiveInt(body.admission_id)) {
    problems.push('admission_id must be a positive integer');
  }
  if (NOTE_TYPES.includes(body.note_type)) problems.push(...contentProblems(body.note_type, body.content));
  if (problems.length) return { problems };

  const note = {
    nric,
    author_role: body.author_role,
    author_id: body.author_id,
    note_type: body.note_type,
    content: body.note_type === 'triage' ? triageContent(body.content) : body.content,
    created_at: new Date(),
  };
  if (body.admission_id != null) note.admission_id = body.admission_id;
  return { problems: [], note };
}

function triageContent(c) {
  return {
    reported_condition: c.reported_condition.trim(),
    assessed_condition: c.assessed_condition.trim(),
    urgency: c.urgency,
  };
}

/**
 * Cross-database integrity: MongoDB has no foreign keys, so check the
 * PostgreSQL rows a note points at. Returns an error message or null.
 */
async function missingReference({ nric, author_role, author_id, admission_id }) {
  // Table/column come from this fixed map, never from the request.
  const author = author_role === 'doctor'
    ? 'SELECT 1 FROM doctors WHERE doctor_id = $2'
    : 'SELECT 1 FROM nurses WHERE nurse_id = $2';
  const { rows: [found] } = await pool.query(
    `SELECT EXISTS (SELECT 1 FROM patients WHERE nric = $1) AS patient,
            EXISTS (${author}) AS author,
            ($3::int IS NULL
             OR EXISTS (SELECT 1 FROM admissions WHERE admission_id = $3 AND nric = $1)) AS admission`,
    [nric, author_id, admission_id ?? null],
  );
  if (!found.patient) return `Patient ${nric} does not exist`;
  if (!found.author) return `${author_role === 'doctor' ? 'Doctor' : 'Nurse'} ${author_id} does not exist`;
  if (!found.admission) return `Admission ${admission_id} does not belong to patient ${nric}`;
  return null;
}

// ---------------------------------------------------------------------------
// Authorship (HTA 4.3). Which roles may use these routes at all is decided in
// auth.js; here: doctors and nurses may only write and edit notes as
// themselves. Admins may act for anyone.
// ---------------------------------------------------------------------------
function ownStaffId(user) {
  if (user?.role === 'doctor') return user.doctor_id;
  if (user?.role === 'nurse') return user.nurse_id;
  return null;
}

/** Fill in the author from the login when the body leaves it out. */
function withDefaultAuthor(user, body) {
  if (!isPlainObject(body)) return body;
  if (user?.role !== 'doctor' && user?.role !== 'nurse') return body;
  return { author_role: user.role, author_id: ownStaffId(user), ...body };
}

/** Error message if `user` may not act as this note's author, else null. */
function authorshipProblem(user, { author_role, author_id }) {
  if (!user) return 'Please log in';
  if (user.role === 'admin') return null;
  if (user.role !== author_role || ownStaffId(user) == null || ownStaffId(user) !== author_id) {
    return `A ${user.role} can only write or edit notes as themselves`;
  }
  return null;
}

function parseId(id) {
  return ObjectId.isValid(id) && String(new ObjectId(id)) === id.toLowerCase() ? new ObjectId(id) : null;
}

/** Turn MongoDB failures into clear HTTP errors; anything else goes to app.js's handler. */
export function sendMongoError(error, res, next) {
  if (error?.code === 121) {
    return res.status(400).json({ error: 'Note does not match the clinical-notes schema' });
  }
  if (['MongoServerSelectionError', 'MongoNetworkError', 'MongoTopologyClosedError'].includes(error?.name)) {
    return res.status(503).json({ error: 'MongoDB is not reachable' });
  }
  next(error);
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
router.get('/', async (req, res, next) => {
  try {
    const filter = {};
    const problems = [];
    const { nric, q, note_type, author_role, author_id, admission_id, limit } = req.query;

    if (nric !== undefined) {
      filter.nric = toNric(nric);
      if (!NRIC_RE.test(filter.nric)) problems.push('nric must look like S1234567A');
    }
    if (note_type !== undefined) {
      if (NOTE_TYPES.includes(note_type)) filter.note_type = note_type;
      else problems.push(`note_type must be one of ${NOTE_TYPES.join(', ')}`);
    }
    if (author_role !== undefined) {
      if (AUTHOR_ROLES.includes(author_role)) filter.author_role = author_role;
      else problems.push(`author_role must be one of ${AUTHOR_ROLES.join(', ')}`);
    }
    for (const [name, value] of [['author_id', author_id], ['admission_id', admission_id]]) {
      if (value === undefined) continue;
      const n = Number(value);
      if (isPositiveInt(n)) filter[name] = n;
      else problems.push(`${name} must be a positive integer`);
    }
    if (typeof q === 'string' && q.trim()) filter.$text = { $search: q.trim().slice(0, 200) };
    const max = limit === undefined ? DEFAULT_LIMIT : Number(limit);
    if (!isPositiveInt(max) || max > MAX_LIMIT) problems.push(`limit must be 1-${MAX_LIMIT}`);
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });

    await ensureNotesCollection();
    const found = await notes().find(filter).sort({ created_at: -1 }).limit(max).toArray();
    res.json(found);
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const _id = parseId(req.params.id);
    if (!_id) return res.status(400).json({ error: 'Invalid note id' });
    await ensureNotesCollection();
    const note = await notes().findOne({ _id });
    if (!note) return res.status(404).json({ error: 'Note not found' });
    res.json(note);
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const { problems, note } = buildNewNote(withDefaultAuthor(req.user, req.body));
    if (problems.length) return res.status(400).json({ error: problems.join('; ') });
    const notAllowed = authorshipProblem(req.user, note);
    if (notAllowed) return res.status(403).json({ error: notAllowed });
    const missing = await missingReference(note);
    if (missing) return res.status(409).json({ error: missing });

    await ensureNotesCollection();
    const { insertedId } = await notes().insertOne(note);
    res.status(201).json({ _id: insertedId, ...note });
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const _id = parseId(req.params.id);
    if (!_id) return res.status(400).json({ error: 'Invalid note id' });
    const body = isPlainObject(req.body) ? req.body : {};
    const locked = ['nric', 'author_role', 'author_id', 'note_type', 'created_at', '_id']
      .filter((field) => Object.hasOwn(body, field));
    if (locked.length) return res.status(400).json({ error: `Cannot change ${locked.join(', ')}` });
    if (!Object.hasOwn(body, 'content') && !Object.hasOwn(body, 'admission_id')) {
      return res.status(400).json({ error: 'Send content and/or admission_id to update' });
    }

    await ensureNotesCollection();
    const existing = await notes().findOne({ _id });
    if (!existing) return res.status(404).json({ error: 'Note not found' });
    const notAllowed = authorshipProblem(req.user, existing);
    if (notAllowed) return res.status(403).json({ error: notAllowed });

    const $set = { updated_at: new Date() };
    const $unset = {};
    if (Object.hasOwn(body, 'content')) {
      const problems = contentProblems(existing.note_type, body.content);
      if (problems.length) return res.status(400).json({ error: problems.join('; ') });
      $set.content = existing.note_type === 'triage' ? triageContent(body.content) : body.content;
    }
    if (Object.hasOwn(body, 'admission_id')) {
      if (body.admission_id === null) {
        $unset.admission_id = '';
      } else if (!isPositiveInt(body.admission_id)) {
        return res.status(400).json({ error: 'admission_id must be a positive integer or null' });
      } else {
        const missing = await missingReference({ ...existing, admission_id: body.admission_id });
        if (missing) return res.status(409).json({ error: missing });
        $set.admission_id = body.admission_id;
      }
    }

    const update = Object.keys($unset).length ? { $set, $unset } : { $set };
    const updated = await notes().findOneAndUpdate({ _id }, update, { returnDocument: 'after' });
    if (!updated) return res.status(404).json({ error: 'Note not found' });
    res.json(updated);
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const _id = parseId(req.params.id);
    if (!_id) return res.status(400).json({ error: 'Invalid note id' });
    await ensureNotesCollection();
    const { deletedCount } = await notes().deleteOne({ _id });
    if (!deletedCount) return res.status(404).json({ error: 'Note not found' });
    res.status(204).send();
  } catch (error) {
    sendMongoError(error, res, next);
  }
});

// ---------------------------------------------------------------------------
// POST /api/triage  (body = TriageRequest in src/types/api.ts, response = TriageNote)
// ---------------------------------------------------------------------------
export async function postTriage(req, res, next) {
  const body = isPlainObject(req.body) ? req.body : {};
  // A logged-in nurse triages as themselves; only an admin may name another nurse.
  const nurseId = body.nurse_id ?? (req.user?.role === 'nurse' ? req.user.nurse_id : undefined);
  const { problems, note } = buildNewNote({
    nric: body.nric,
    author_role: 'nurse',
    author_id: nurseId,
    note_type: 'triage',
    content: {
      reported_condition: body.reported_condition,
      assessed_condition: body.assessed_condition,
      urgency: body.urgency,
    },
  });
  if (problems.length) {
    // Report problems using the triage request's own field names.
    const message = problems.join('; ').replace('author_id', 'nurse_id').replaceAll('content.', '');
    return res.status(400).json({ error: message });
  }
  const notAllowed = authorshipProblem(req.user, note);
  if (notAllowed) {
    return res.status(403).json({ error: req.user?.role === 'nurse' ? 'A nurse can only triage as themselves' : notAllowed });
  }

  // The nurse assignment (PostgreSQL) and the triage note (MongoDB) are saved
  // together: if the note cannot be written, the assignment is rolled back.
  let client;
  let insertedId = null;
  try {
    await ensureNotesCollection();
    client = await pool.connect();
    await client.query('BEGIN');
    // Foreign keys reject an unknown patient or nurse (409 via app.js).
    await client.query(
      'INSERT INTO patientnurses (nric, nurse_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [note.nric, note.author_id],
    );
    ({ insertedId } = await notes().insertOne(note));
    await client.query('COMMIT');
    res.status(201).json({ _id: insertedId, ...note });
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    // COMMIT failed after the note was written: remove the note so both stores agree.
    if (insertedId) await notes().deleteOne({ _id: insertedId }).catch(() => {});
    sendMongoError(error, res, next);
  } finally {
    client?.release();
  }
}
