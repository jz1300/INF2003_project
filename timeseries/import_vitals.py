"""Import timeseries/data/medical_vitals.csv into MongoDB Telemetry_Collection (HTA 1.3).

    py timeseries/import_vitals.py              Windows
    python3 timeseries/import_vitals.py         Mac / Linux
    ... --recreate                              rebuild Telemetry_Collection as a time-series
                                                collection first (DELETES every reading in it)

Needs:  pip install pymongo  and MongoDB 7 or newer.
Settings: MONGO_URL and MONGO_DB, from the environment or express/.env
(defaults mongodb://localhost:27017 and hospital_operations).

What it does:
  1. Makes sure Telemetry_Collection is a time-series collection (timeField `timestamp`,
     metaField `metadata`), the same as mongo-init/01-init.js and the API create it.
  2. Converts each CSV row to the TelemetryReading shape the API and frontend use
     (src/types/nonRelational.ts): { timestamp, metadata: { nric, bed_id }, heart_rate, spo2,
     bp_systolic, bp_diastolic, temperature }.
  3. Replaces only what an earlier run of this script imported (the same patients, within the
     CSV's time range). Live readings from POST /api/vitals or the simulator are kept, so it is
     safe to run again.
"""
import csv
import os
import sys
from datetime import datetime

import pymongo

HERE = os.path.dirname(os.path.abspath(__file__))
CSV_FILE_PATH = os.path.join(HERE, "data", "medical_vitals.csv")
COLLECTION = "Telemetry_Collection"
TIMESERIES = {"timeField": "timestamp", "metaField": "metadata", "granularity": "minutes"}

# The dataset's 7 patients (P001-P007) mapped to 7 seeded PostgreSQL patients
# (seed_sql_pg/01_patients.sql). bed_id is the patient's bed in seed_sql_pg/06_admissions.sql
# (their current or latest admission); None for the two patients who have never been admitted.
PATIENT_MAPPING = {
    "P001": ("S0227680N", 46),    # admission 33, Admitted
    "P002": ("S0250165H", 6),     # admission 19, Admitted
    "P003": ("T5808631Y", None),  # no admission
    "P004": ("T1333204D", 17),    # admission 39, Pending
    "P005": ("T0268310V", None),  # no admission
    "P006": ("S7988348F", 16),    # admission 16, Discharged
    "P007": ("T3676065H", 54),    # admission 31, Admitted
}


def setting(name, default):
    """Environment variable, else the value in express/.env, else the default."""
    if os.environ.get(name):
        return os.environ[name]
    env_file = os.path.join(HERE, "..", "express", ".env")
    if os.path.exists(env_file):
        with open(env_file, encoding="utf-8") as f:
            for line in f:
                key, sep, value = line.strip().partition("=")
                if sep and key.strip() == name and value.strip():
                    return value.strip()
    return default


def read_csv():
    documents = []
    with open(CSV_FILE_PATH, mode="r", encoding="utf-8") as file:
        # Skip the header comment lines that start with '#'
        reader = csv.DictReader(line for line in file if not line.startswith("#"))
        for row in reader:
            patient = PATIENT_MAPPING.get(row["Patient_ID"].strip())
            if not patient:
                continue
            nric, bed_id = patient
            documents.append({
                "timestamp": datetime.strptime(row["Timestamp"].strip(), "%Y-%m-%d %H:%M:%S"),
                "metadata": {"nric": nric, "bed_id": bed_id},
                "heart_rate": int(row["Heart_Rate_bpm"]),
                "spo2": float(row["SpO2_Pct"]),
                "bp_systolic": int(row["BP_Systolic_mmHg"]),
                "bp_diastolic": int(row["BP_Diastolic_mmHg"]),
                "temperature": float(row["Temperature_C"]),
            })
    return documents


def ensure_timeseries(db, recreate):
    info = next(db.list_collections(filter={"name": COLLECTION}), None)
    if info and recreate:
        db.drop_collection(COLLECTION)
        print(f"Dropped {COLLECTION} (--recreate)")
        info = None
    if info is None:
        db.create_collection(COLLECTION, timeseries=TIMESERIES)
        print(f"Created {COLLECTION} as a time-series collection")
    elif info.get("type") != "timeseries":
        print(f"NOTE: {COLLECTION} is an ordinary collection (made before this setup). The import still works,")
        print("      but run again with --recreate to rebuild it as a time-series collection (deletes all readings).")
    db[COLLECTION].create_index([("metadata.nric", 1), ("timestamp", 1)], name="nric_time")


def main():
    recreate = "--recreate" in sys.argv[1:]
    url = setting("MONGO_URL", "mongodb://localhost:27017")
    db_name = setting("MONGO_DB", "hospital_operations")
    client = pymongo.MongoClient(url, serverSelectionTimeoutMS=3000)
    db = client[db_name]

    documents = read_csv()
    if not documents:
        sys.exit(f"No readings found in {CSV_FILE_PATH}")
    ensure_timeseries(db, recreate)
    collection = db[COLLECTION]

    # Remove what an earlier import left (old flat format or this format), but only for these
    # patients inside the CSV's time range, so live readings are kept.
    nrics = sorted({d["metadata"]["nric"] for d in documents})
    first = min(d["timestamp"] for d in documents)
    last = max(d["timestamp"] for d in documents)
    replaced = collection.delete_many({
        "timestamp": {"$gte": first, "$lte": last},
        "$or": [{"metadata.nric": {"$in": nrics}}, {"patient_id": {"$in": nrics}}],
    }).deleted_count

    result = collection.insert_many(documents, ordered=False)
    print(f"Imported {len(result.inserted_ids)} readings for {len(nrics)} patients "
          f"({first:%Y-%m-%d %H:%M} to {last:%Y-%m-%d %H:%M}) into {db_name}.{COLLECTION}"
          + (f", replacing {replaced} from an earlier import" if replaced else ""))

    # The vitals retention job (HTA 3.4) treats hours before `sealed_before` as final and deletes raw
    # readings that arrive for them later. Warn if that would remove what was just imported.
    state = db["Telemetry_Retention"].find_one({"_id": "raw"})
    sealed = state and state.get("sealed_before")
    if sealed and sealed.replace(tzinfo=None) > first:
        print(f"WARNING: retention already finalised the hours before {sealed:%Y-%m-%d %H:%M} UTC. Its next run will")
        print("         delete these imported readings again (their hourly averages are kept). To keep the raw")
        print('         readings for a demo, delete that setting first: db.Telemetry_Retention.deleteOne({_id: "raw"})')


if __name__ == "__main__":
    main()
