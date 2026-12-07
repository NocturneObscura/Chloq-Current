"""Read-only audit of the pinned, locally reviewed Laya bundle; no training."""
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

LAB = Path('/home/nocturneobscura/Laya-Lab')
BUNDLE = LAB / 'artifacts/laya_pipeline_v1.joblib'
EXPECTED = '6b8964937e1b6a683c87a86a3099814a40d91eebd55e1326317183f57846afe8'
digest = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
# joblib is executable serialization: refuse any artifact not already reviewed.
if digest != EXPECTED:
    raise SystemExit('Bundle changed; audit refuses unreviewed executable serialization')
sys.path.insert(0, str(LAB))
import joblib
import numpy as np
from sklearn.metrics import roc_auc_score, brier_score_loss, accuracy_score

bundle = joblib.load(BUNDLE)
model = bundle['quality_model']
data = bundle['test_data']
y = np.asarray(data['y_q_test'])
records = data['test_records']
derived = np.array([int(r['quality_evaluation']['meets_quality']) for r in records])
classes = model.base_model.classes_.tolist()
calibration_classes = model.platt_model.classes_.tolist() if model.platt_model else None
if classes != [0, 1] or (calibration_classes is not None and calibration_classes != [0, 1]):
    raise SystemExit('Unexpected class order; probability column semantics unresolved')
if not np.array_equal(y, derived):
    raise SystemExit('Stored target disagrees with record quality labels')
prob = model.predict_probability(data['X_test'])
raw = model.base_model.predict_proba(data['X_test'])[:, 1]
groups = Counter(r['benchmark_id'] for r in records)
majority = max(Counter(y.tolist()).values()) / len(y)
print(json.dumps({
    'scope': 'pinned synthetic bundle audit; not live routing acceptance',
    'sha256': digest, 'positive_label': 'meets_quality=true',
    'base_classes': classes, 'calibrator_classes': calibration_classes,
    'labels_match_records': True, 'label_inversion_demonstrated': False,
    'rows': len(y), 'independent_benchmark_groups': len(groups), 'groups': dict(groups),
    'class_counts': dict(Counter(y.tolist())), 'majority_accuracy': majority,
    'model_accuracy': float(accuracy_score(y, prob >= .5)),
    'raw_auc': float(roc_auc_score(y, raw)),
    'calibrated_auc': float(roc_auc_score(y, prob)),
    'brier': float(brier_score_loss(y, prob)),
    'calibrator_slope': model.platt_model.coef_.tolist() if model.platt_model else None,
    'promotion': 'blocked: synthetic labels and three task clusters insufficient',
    'writes_to_lab': False, 'retrained': False
}, indent=2))
