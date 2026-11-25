"""Check the vitals import (HTA 1.3): every reading can be found by patient and time range.

    py timeseries/verify_telemetry.py          (python3 on Mac / Linux)

Prints the collection type, the readings per patient, and one patient + time-range query,
which is the same filter GET /api/vitals/:nric?from=&to= uses.
"""
from datetime import datetime

from import_vitals import COLLECTION, PATIENT_MAPPING, setting

import pymongo

client = pymongo.MongoClient(setting("MONGO_URL", "mongodb://localhost:27017"), serverSelectionTimeoutMS=3000)
db = client[setting("MONGO_DB", "hospital_operations")]
telemetry = db[COLLECTION]

info = next(db.list_collections(filter={"name": COLLECTION}), {})
print(f"{COLLECTION}: {info.get('type', 'missing')}, {telemetry.count_documents({})} readings in total")


def patient_filter(nric):
    # Both shapes: metadata.nric (import / API) and the old flat patient_id
    return {"$or": [{"metadata.nric": nric}, {"patient_id": nric}]}


total = 0
for _, (nric, bed_id) in sorted(PATIENT_MAPPING.items()):
    readings = list(telemetry.find(patient_filter(nric), {"timestamp": 1}).sort("timestamp", 1))
    total += len(readings)
    span = f"{readings[0]['timestamp']:%Y-%m-%d %H:%M} to {readings[-1]['timestamp']:%Y-%m-%d %H:%M}" if readings else "-"
    print(f"  {nric}  bed {str(bed_id):>4}  {len(readings):4} readings  {span}")
print(f"  {total} readings for the {len(PATIENT_MAPPING)} CSV patients")

# One patient within a time window
nric, start, end = "S0227680N", datetime(2026, 3, 29, 0, 0), datetime(2026, 3, 29, 12, 0)
window = telemetry.find({**patient_filter(nric), "timestamp": {"$gte": start, "$lte": end}}).sort("timestamp", 1)
rows = list(window)
print(f"\n{nric} from {start:%Y-%m-%d %H:%M} to {end:%Y-%m-%d %H:%M}: {len(rows)} readings")
for r in rows[:5]:
    print(f"  {r['timestamp']:%Y-%m-%d %H:%M}  HR {r.get('heart_rate')}  SpO2 {r.get('spo2')}  "
          f"BP {r.get('bp_systolic', r.get('systolic_bp'))}/{r.get('bp_diastolic', r.get('diastolic_bp'))}  "
          f"Temp {r.get('temperature')}")
if len(rows) > 5:
    print(f"  ... and {len(rows) - 5} more")
