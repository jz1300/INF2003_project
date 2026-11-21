from pymongo import MongoClient
from datetime import datetime

client = MongoClient("mongodb://localhost:27017/")
db = client["hospital_operations"]
telemetry_collection = db["Telemetry_Collection"]

# Test query: Find vitals for a specific patient within a time range
test_nric = "S0227680N"
query = {
    "patient_id": test_nric,
    "timestamp": {
        "$gte": datetime(2020, 1, 1),
        "$lte": datetime(2030, 12, 31)
    }
}

results = list(telemetry_collection.find(query))
print(f"Found {len(results)} sample readings for patient {test_nric}:")
for r in results:
    print(r)