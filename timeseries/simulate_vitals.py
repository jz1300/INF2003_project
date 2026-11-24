import argparse
import json
import random
import time
import urllib.request
from datetime import datetime, timedelta, timezone

API_BASE = "http://localhost:3000/api"


def request_json(method: str, path: str, payload: dict | None = None, token: str | None = None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(f"{API_BASE}{path}", data=data, headers=headers, method=method)
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def generate_reading(nric: str, bed_id: int | None, timestamp: datetime, alert_spike: bool = False) -> dict:
    if alert_spike:
        # Occasional out-of-range reading so the Dashboard "Vitals alerts" panel also has live data
        return {
            "nric": nric,
            "bed_id": bed_id,
            "timestamp": timestamp.isoformat(),
            "heart_rate": random.randint(118, 132),
            "spo2": random.randint(88, 91),
            "bp_systolic": random.randint(155, 172),
            "bp_diastolic": random.randint(96, 108),
            "temperature": round(random.uniform(38.4, 39.2), 1),
        }

    return {
        "nric": nric,
        "bed_id": bed_id,
        "timestamp": timestamp.isoformat(),
        "heart_rate": random.randint(66, 92),
        "spo2": random.randint(96, 100),
        "bp_systolic": random.randint(110, 132),
        "bp_diastolic": random.randint(70, 86),
        "temperature": round(random.uniform(36.4, 37.3), 1),
    }


def main():
    parser = argparse.ArgumentParser(description="Seed and stream live vitals for all admitted patients.")
    parser.add_argument("--username", default="admin", help="API login username (default: admin)")
    parser.add_argument("--password", default="Hospital@2003!", help="API login password")
    parser.add_argument("--points", type=int, default=6, help="Historical points per patient in the last 3 hours")
    parser.add_argument("--stream", action="store_true", help="Keep streaming a new reading every 15s after seeding")
    args = parser.parse_args()

    # 1. Log in to get JWT
    auth = request_json("POST", "/auth/login", {"username": args.username, "password": args.password})
    token = auth["token"]

    # 2. Fetch all admissions and filter to currently Admitted patients
    admissions = request_json("GET", "/admissions", token=token)
    admitted = [a for a in admissions if a.get("admission_status") == "Admitted"]

    if not admitted:
        print("No admitted patients found.")
        return

    print(f"Found {len(admitted)} admitted patients. Seeding {args.points} readings each...")
    now = datetime.now(timezone.utc)

    # 3. Backfill points over the last 3 hours so every patient immediately shows a full trend line
    total_inserted = 0
    for idx, adm in enumerate(admitted):
        nric = adm["nric"].strip()
        bed_id = adm.get("bed_id")
        for step in range(args.points):
            ts = now - timedelta(minutes=30 * (args.points - 1 - step))
            # Trigger an alert spike on the latest reading of every 8th patient for realism
            spike = (step == args.points - 1) and (idx % 8 == 0)
            reading = generate_reading(nric, bed_id, ts, alert_spike=spike)
            request_json("POST", "/vitals", reading, token=token)
            total_inserted += 1

    print(f"Done! Inserted {total_inserted} readings across {len(admitted)} patients.")

    # 4. Optional live stream mode (matches the UI's 15-second auto-refresh)
    if args.stream:
        print("Streaming live vitals every 15 seconds (Press Ctrl+C to stop)...")
        try:
            while True:
                time.sleep(15)
                ts = datetime.now(timezone.utc)
                for adm in admitted:
                    reading = generate_reading(adm["nric"].strip(), adm.get("bed_id"), ts)
                    request_json("POST", "/vitals", reading, token=token)
                print(f"[{ts.strftime('%H:%M:%S')}] Pushed live readings for {len(admitted)} patients.")
        except KeyboardInterrupt:
            print("\nStopped streaming.")


if __name__ == "__main__":
    main()