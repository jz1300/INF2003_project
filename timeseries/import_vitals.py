import csv
import os
import pymongo
from datetime import datetime

# 1. Connect to MongoDB container on port 27017
client = pymongo.MongoClient("mongodb://localhost:27017/")
db = client["hospital_operations"]
collection = db["Telemetry_Collection"]

# Clear any previous runs (optional during testing)
collection.delete_many({})

# 2. Map dataset's 7 Patient IDs (P001-P007) to 7 seeded PostgreSQL NRICs
# (Using NRICs from seed_sql_pg/01_patients.sql)
PATIENT_MAPPING = {
    "P001": ("S0227680N", 1),  # (NRIC, Assigned Bed ID)
    "P002": ("S0250165H", 2),
    "P003": ("T5808631Y", 3),
    "P004": ("T1333204D", 4),
    "P005": ("T0268310V", 5),
    "P006": ("S7988348F", 6),
    "P007": ("T3676065H", 7),
}

CSV_FILE_PATH = os.path.join(os.path.dirname(__file__), "data", "medical_vitals.csv")

documents = []

with open(CSV_FILE_PATH, mode="r", encoding="utf-8") as file:
    # Filter out header comment lines starting with '#'
    non_comment_lines = (line for line in file if not line.startswith("#"))
    reader = csv.DictReader(non_comment_lines)

    for row in reader:
        raw_patient_id = row["Patient_ID"].strip()
        
        if raw_patient_id in PATIENT_MAPPING:
            nric, bed_id = PATIENT_MAPPING[raw_patient_id]
            
            # Format document to match team non-relational schema
            doc = {
                "patient_id": nric,
                "bed_id": bed_id,
                "timestamp": datetime.strptime(row["Timestamp"].strip(), "%Y-%m-%d %H:%M:%S"),
                "heart_rate": int(row["Heart_Rate_bpm"]),
                "spo2": float(row["SpO2_Pct"]),
                "systolic_bp": int(row["BP_Systolic_mmHg"]),
                "diastolic_bp": int(row["BP_Diastolic_mmHg"]),
                "temperature": float(row["Temperature_C"]),
            }
            documents.append(doc)

# 3. Bulk insert documents into MongoDB
if documents:
    result = collection.insert_many(documents)
    print(f"Successfully inserted {len(result.inserted_ids)} telemetry records into MongoDB!")
else:
    print("No records found to insert. Check CSV path.")