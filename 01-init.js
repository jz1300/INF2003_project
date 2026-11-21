// Runs automatically (mongosh) on first start of the Docker mongo container.
// Creates Clinical_Notes_Collection for Tasks 1.3 / 3.5.
//
// The Express API also creates/updates this collection on first use
// (express/src/routes/notes.js), so a Windows MongoDB without this script
// still gets it. Keep the two validators the same.
//
// Document shape = ClinicalNote in src/types/nonRelational.ts.
// The vitals time-series collection (Telemetry_Collection) belongs to the
// telemetry model/import, so it is not created here.

const database = db.getSiblingDB(process.env.MONGO_INITDB_DATABASE || "hospital_operations");

database.createCollection("Clinical_Notes_Collection", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nric", "author_role", "author_id", "note_type", "content", "created_at"],
      properties: {
        nric: { bsonType: "string", pattern: "^[STFGM]\\d{7}[A-Z]$", description: "patients.nric" },
        admission_id: { bsonType: "number", minimum: 1, description: "Optional admissions.admission_id" },
        author_role: { enum: ["doctor", "nurse"] },
        author_id: { bsonType: "number", minimum: 1, description: "doctor_id or nurse_id" },
        note_type: { enum: ["triage", "clinical"] },
        content: { bsonType: "object" },
        created_at: { bsonType: "date" },
        updated_at: { bsonType: "date" }
      },
      // Triage notes must carry the three triage fields; clinical notes are free-form.
      oneOf: [
        {
          properties: {
            note_type: { enum: ["triage"] },
            content: {
              bsonType: "object",
              required: ["reported_condition", "assessed_condition", "urgency"],
              properties: {
                reported_condition: { bsonType: "string", minLength: 1 },
                assessed_condition: { bsonType: "string", minLength: 1 },
                urgency: { enum: ["low", "medium", "high", "critical"] }
              }
            }
          }
        },
        { properties: { note_type: { enum: ["clinical"] } } }
      ]
    }
  },
  validationLevel: "strict",
  validationAction: "error"
});

const notes = database.Clinical_Notes_Collection;
notes.createIndex({ nric: 1, created_at: -1 }, { name: "nric_newest_first" });
notes.createIndex({ author_role: 1, author_id: 1 }, { name: "by_author" });
notes.createIndex({ admission_id: 1 }, { name: "by_admission", sparse: true });
notes.createIndex({ "$**": "text" }, { name: "notes_keyword_search" });
