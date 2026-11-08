// Runs automatically on first start of the mongo container.
// Creates the clinical_notes collection for Task 1.3.
// The vitals time-series collection is created by Jaskreet's data model/import
// (patient_id + bed_id as tags, vitals as fields), so it is not created here.

const database = db.getSiblingDB("hospital_ops");

database.createCollection("clinical_notes", {
  validator: {
    $jsonSchema: {
      bsonType: "object",
      required: ["nric", "doctor_id", "note_type", "note_text", "created_at"],
      properties: {
        nric: { bsonType: "string", description: "Patient NRIC (matches Patient.nric in MariaDB)" },
        admission_id: { bsonType: "string", description: "Optional link to Admissions.admission_id" },
        doctor_id: { bsonType: "string", description: "Matches Doctor.doctor_id" },
        note_type: {
          enum: ["progress", "consultation", "discharge", "nursing", "operation"],
          description: "Kind of clinical note"
        },
        note_text: { bsonType: "string" },
        created_at: { bsonType: "date" }
      }
    }
  }
});

database.clinical_notes.createIndex({ nric: 1, created_at: -1 });
database.clinical_notes.createIndex({ admission_id: 1 });
database.clinical_notes.createIndex({ doctor_id: 1 });
