"""
Creates demo_dataset.csv:
  - 50 000 rows total
  - 90% benign (45 000) + 10% attacks (5 000)
  - Sorted from LATEST timestamp to OLDEST (newest events first)
  - Original file is never modified
"""

import csv
import random
from datetime import datetime

SRC  = 'C:/Users/Mesha/Desktop/dashboard_System_Health/data/phase2_final_results.csv'
DST  = 'C:/Users/Mesha/Desktop/dashboard_System_Health/data/demo_dataset.csv'

TARGET_TOTAL   = 50_000
TARGET_BENIGN  = int(TARGET_TOTAL * 0.90)   # 45 000
TARGET_ATTACKS = TARGET_TOTAL - TARGET_BENIGN  # 5 000

print(f"Reading {SRC} …")

benign  = []
attacks = []

with open(SRC, newline='', encoding='utf-8') as f:
    reader = csv.DictReader(f)
    fieldnames = reader.fieldnames
    for row in reader:
        if row.get('Attack', '').strip() == 'Benign':
            benign.append(row)
        else:
            attacks.append(row)

print(f"  Found {len(benign):,} benign rows  and  {len(attacks):,} attack rows")

# Sample — cap at what's available
n_benign  = min(TARGET_BENIGN,  len(benign))
n_attacks = min(TARGET_ATTACKS, len(attacks))

random.seed(42)
sampled_benign  = random.sample(benign,  n_benign)
sampled_attacks = random.sample(attacks, n_attacks)

combined = sampled_benign + sampled_attacks

# Sort LATEST → OLDEST
def parse_ts(row):
    try:
        return datetime.strptime(row.get('TIMESTAMP', ''), '%Y-%m-%d %H:%M:%S')
    except ValueError:
        return datetime.min

combined.sort(key=parse_ts, reverse=True)

print(f"  Writing {len(combined):,} rows  ({n_benign:,} benign + {n_attacks:,} attacks)  …")
print(f"  Date range: {parse_ts(combined[-1])}  to  {parse_ts(combined[0])}")

with open(DST, 'w', newline='', encoding='utf-8') as f:
    writer = csv.DictWriter(f, fieldnames=fieldnames)
    writer.writeheader()
    writer.writerows(combined)

print(f"Done → {DST}")
