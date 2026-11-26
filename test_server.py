"""
PyBI Studio – Automated FastAPI Backend Test Suite
Tests all endpoints in server.py using temporary user-upload fixtures.
"""

import io
import json
import os
import sqlite3
import tempfile
import unittest
import pandas as pd
from fastapi.testclient import TestClient
from server import app, UPLOADS_DIR


def build_test_records(n=60):
    records = []
    regions = ["North", "South", "East", "West"]
    categories = ["Hardware", "Software", "Services"]
    for i in range(n):
        price = round(20.0 + (i % 10) * 12.5, 2)
        qty = (i % 5) + 1
        discount = round((i % 4) * 0.05, 2)
        revenue = round(price * qty * (1 - discount) + (i % 3) * 4.0, 2)
        returned = 1 if (discount >= 0.1 and qty <= 2) else 0
        records.append({
            "order_id": i + 1,
            "region": regions[i % len(regions)],
            "category": categories[i % len(categories)],
            "unit_price": price,
            "quantity": qty,
            "discount": discount,
            "revenue": revenue,
            "returned": returned,
        })
    # Add 2 duplicate rows for cleaning tests
    records.append(dict(records[0]))
    records.append(dict(records[1]))
    return records


class ServerApiTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.records = build_test_records(60)
        cls.created_uploads = []

    @classmethod
    def tearDownClass(cls):
        for fname in cls.created_uploads:
            fp = os.path.join(UPLOADS_DIR, fname)
            if os.path.exists(fp):
                try:
                    os.remove(fp)
                except OSError:
                    pass

    def test_01_health(self):
        res = self.client.get('/api/health')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data.get('status'), 'ok')
        self.assertIn('FastAPI', data.get('architecture', ''))

    def test_02_upload_csv(self):
        df = pd.DataFrame(self.records)
        csv_bytes = df.to_csv(index=False).encode('utf-8')
        self.created_uploads.append('test_upload.csv')
        res = self.client.post(
            '/api/upload',
            files={'file': ('test_upload.csv', io.BytesIO(csv_bytes), 'text/csv')}
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['rows'], len(self.records))
        self.assertIn('revenue', data['columns'])

    def test_03_upload_json(self):
        json_bytes = json.dumps(self.records).encode('utf-8')
        self.created_uploads.append('test_upload.json')
        res = self.client.post(
            '/api/upload',
            files={'file': ('test_upload.json', io.BytesIO(json_bytes), 'application/json')}
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['rows'], len(self.records))

    def test_04_upload_sqlite_and_query(self):
        tmp_db = tempfile.NamedTemporaryFile(suffix='.db', delete=False)
        tmp_db.close()
        try:
            conn = sqlite3.connect(tmp_db.name)
            pd.DataFrame(self.records).to_sql('orders', conn, index=False, if_exists='replace')
            conn.close()
            with open(tmp_db.name, 'rb') as f:
                db_bytes = f.read()
        finally:
            os.unlink(tmp_db.name)

        self.created_uploads.append('test_upload.db')
        res = self.client.post(
            '/api/upload',
            files={'file': ('test_upload.db', io.BytesIO(db_bytes), 'application/x-sqlite3')}
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data['tables'], ['orders'])
        self.assertEqual(data['rows'], len(self.records))

        q_res = self.client.post('/api/sqlite/query', json={
            'query': 'SELECT region, revenue FROM orders LIMIT 10',
            'database': 'test_upload.db'
        })
        self.assertEqual(q_res.status_code, 200)
        q_data = q_res.json()
        self.assertEqual(len(q_data['data']), 10)
        self.assertEqual(q_data['columns'], ['region', 'revenue'])

    def test_05_profile(self):
        res = self.client.post('/api/profile', json={'data': self.records})
        self.assertEqual(res.status_code, 200)
        profile = res.json()
        self.assertEqual(profile['summary']['totalRecords'], len(self.records))
        self.assertIn('columnProfiles', profile)
        self.assertIn('correlationMatrix', profile)

    def test_06_clean(self):
        res = self.client.post('/api/clean', json={
            'data': self.records,
            'operations': [{'type': 'drop_duplicates'}]
        })
        self.assertEqual(res.status_code, 200)
        cleaned = res.json()
        self.assertEqual(cleaned['rows'], 60)
        self.assertIn('log', cleaned)

    def test_07_ml_train_regression_models(self):
        for algo in ['linear', 'ridge', 'svr', 'tree', 'rf']:
            res = self.client.post('/api/ml/train', json={
                'data': self.records,
                'target': 'revenue',
                'predictors': ['unit_price', 'quantity', 'discount'],
                'task': 'regression',
                'algorithm': algo
            })
            self.assertEqual(res.status_code, 200, f"Failed for {algo}: {res.text}")
            ml = res.json()
            self.assertIn('metrics', ml)
            self.assertIn('R2', ml['metrics'])

    def test_08_ml_train_classification_models(self):
        for algo in ['logistic', 'svc', 'naive_bayes', 'tree', 'rf']:
            res = self.client.post('/api/ml/train', json={
                'data': self.records,
                'target': 'returned',
                'predictors': ['unit_price', 'quantity', 'discount', 'revenue'],
                'task': 'classification',
                'algorithm': algo
            })
            self.assertEqual(res.status_code, 200, f"Failed for {algo}: {res.text}")
            ml = res.json()
            self.assertIn('metrics', ml)
            self.assertIn('Accuracy', ml['metrics'])

    def test_09_ml_compare(self):
        res = self.client.post('/api/ml/compare', json={
            'data': self.records,
            'target': 'revenue',
            'predictors': ['unit_price', 'quantity', 'discount'],
            'task': 'regression'
        })
        self.assertEqual(res.status_code, 200)
        comp = res.json()
        self.assertGreaterEqual(len(comp.get('models', [])), 5)

    def test_10_ml_cluster(self):
        res = self.client.post('/api/ml/cluster', json={
            'data': self.records,
            'features': ['unit_price', 'quantity', 'revenue'],
            'k': 3
        })
        self.assertEqual(res.status_code, 200)
        clust = res.json()
        self.assertEqual(clust.get('k'), 3)
        self.assertEqual(len(clust.get('clusterSizes', [])), 3)

    def test_11_export(self):
        for fmt in ['csv', 'json', 'sqlite']:
            res = self.client.post('/api/export', json={'data': self.records[:15], 'format': fmt})
            self.assertEqual(res.status_code, 200)

    def test_12_settings(self):
        res = self.client.get('/api/settings')
        self.assertEqual(res.status_code, 200)
        res_post = self.client.post('/api/settings', json={'mode': 'midnight', 'accent': 'Indigo'})
        self.assertEqual(res_post.status_code, 200)

    def test_13_static_index(self):
        res = self.client.get('/')
        self.assertEqual(res.status_code, 200)
        self.assertIn(b'PyBI Studio', res.content)


if __name__ == '__main__':
    unittest.main(verbosity=2)
