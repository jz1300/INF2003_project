// Runs automatically (mongosh) on the first start of the Docker mongo container (HTA 1.3).
//
// 1. Clinical_Notes_Collection (Task 3.5), with its validation rules and indexes.
//    The Express API also creates/updates it on first use (express/src/routes/notes.js),
//    so a MongoDB installed on Windows without this script still gets it. Keep the two validators the same.
// 2. Telemetry_Collection (Task 1.3) as a real time-series collection: timeField `timestamp`,
//    metaField `metadata` ({ nric, bed_id }). MongoDB then stores readings bucketed by patient and time.
//    The API (routes/vitals-retention.js) and timeseries/import_vitals.py create it the same way if it is missing.
//
// Document shapes: ClinicalNote and TelemetryReading in src/types/nonRelational.ts.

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

database.createCollection("Telemetry_Collection", {
  timeseries: { timeField: "timestamp", metaField: "metadata", granularity: "minutes" }
});
// Readings for one patient over a time window: GET /api/vitals/:nric?from=&to=
database.Telemetry_Collection.createIndex({ "metadata.nric": 1, timestamp: 1 }, { name: "nric_time" });

print("[hospital-mongo] Created Clinical_Notes_Collection and the Telemetry_Collection time-series collection");
