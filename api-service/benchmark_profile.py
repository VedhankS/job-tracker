"""
benchmark_profile.py - Profiling harness for the Job Tracker API (GET /jobs).

What it does:
  1. Creates a realistic SQLite database: NUM_USERS * ROWS_PER_USER job rows
     (like a real multi-tenant deployment where every user's jobs share one table).
  2. Logs in as user 1 (via JWT) and hits GET /jobs like the frontend dashboard does.
  3. Measures average wall-clock time WITHOUT the profiler.
  4. Measures the raw SQL query time (isolates the database work).
  5. Shows SQLite's query plan (EXPLAIN QUERY PLAN).
  6. Runs the same workload under cProfile and prints the hottest functions.

Usage:  python benchmark_profile.py
"""
import cProfile
import io
import os
import pstats as pstats_mod
import random
import time

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "profile_jobs.db")
if os.path.exists(DB_PATH):
    os.remove(DB_PATH)

from sqlalchemy import insert, text
from flask_jwt_extended import create_access_token

from app import create_app, db, Job

NUM_USERS = 500          # simulated users in the system
ROWS_PER_USER = 200      # jobs each user has tracked (user 1 included)
NUM_TOTAL_ROWS = NUM_USERS * ROWS_PER_USER

COMPANIES = ["Google", "Meta", "Stripe", "OpenAI", "Anthropic", "Netflix",
             "Spotify", "Uber", "Airbnb", "Dropbox", "Shopify", "Datadog"]
ROLES = ["Backend Engineer", "SRE", "Data Engineer", "ML Engineer",
         "Full Stack Developer", "DevOps Engineer", "Platform Engineer"]
STATUSES = ["applied", "interviewing", "offer", "rejected", "ghosted"]
JD = ("We are looking for an experienced engineer comfortable with Python, SQL, "
      "Docker, AWS, Kubernetes and CI/CD. You will design scalable services and "
      "collaborate across teams. ") * 3


def seed():
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": f"sqlite:///{DB_PATH}",
        "JWT_SECRET_KEY": "benchmark-secret",
        "AI_SERVICE_URL": "http://ai-service:5002",
    })
    with app.app_context():
        rows = []
        for user_id in range(1, NUM_USERS + 1):
            for _ in range(ROWS_PER_USER):
                rows.append({
                    "user_id": user_id,
                    "company": random.choice(COMPANIES),
                    "role": random.choice(ROLES),
                    "status": random.choice(STATUSES),
                    "job_description": JD,
                    "match_score": random.randint(0, 100),
                    "tailored_bullets": ["Reduced p99 latency by 40%", "Built RAG pipeline"],
                    "prep_questions": ["Explain vector embeddings vs BM25."],
                    "skills": ["Python", "SQL", "Docker"],
                })
        t0 = time.perf_counter()
        batch_size = 500  # SQLite limits how many bind parameters one statement can take
        for i in range(0, len(rows), batch_size):
            db.session.execute(insert(Job).values(rows[i:i + batch_size]))
        db.session.commit()
        print(f"Seeded {NUM_TOTAL_ROWS:,} rows across {NUM_USERS} users "
              f"({ROWS_PER_USER} per user) in {time.perf_counter() - t0:.1f}s")
    return app


def explain_query_plan(app):
    with app.app_context():
        with db.engine.connect() as conn:
            plan = conn.execute(text("EXPLAIN QUERY PLAN "
                                     "SELECT * FROM job WHERE user_id = 1")).fetchall()
    return "\n    ".join(str(row) for row in plan)


def raw_sql_time(app, n=10):
    """Time the exact query the endpoint runs, without Flask/ORM-object overhead."""
    with app.app_context():
        with db.engine.connect() as conn:
            conn.execute(text("SELECT * FROM job WHERE user_id = 1")).fetchall()  # warm
            t0 = time.perf_counter()
            for _ in range(n):
                conn.execute(text("SELECT * FROM job WHERE user_id = 1")).fetchall()
            return (time.perf_counter() - t0) / n * 1000


def main():
    random.seed(42)
    app = seed()
    with app.app_context():
        token = create_access_token(identity="1")
    headers = {"Authorization": f"Bearer {token}"}
    client = app.test_client()

    print("\n--- SQLite query plan for: SELECT * FROM job WHERE user_id = 1 ---")
    print("   ", explain_query_plan(app))

    client.get("/jobs", headers=headers)  # warm-up (first request does extra work)

    # 1) Wall-clock time of the real endpoint, no profiler overhead
    N = 10
    times = []
    for _ in range(N):
        t0 = time.perf_counter()
        r = client.get("/jobs", headers=headers)
        times.append(time.perf_counter() - t0)
    assert r.status_code == 200 and len(r.get_json()) == ROWS_PER_USER
    avg_ms = sum(times) / N * 1000
    print(f"\n--- GET /jobs (user 1, {ROWS_PER_USER} rows of {NUM_TOTAL_ROWS:,} in table) ---")
    print(f"Average response time : {avg_ms:.1f} ms  (min {min(times)*1000:.1f}, max {max(times)*1000:.1f})")
    print(f"Response size         : {len(r.data) / 1024:.0f} KB")
    print(f"Raw SQL query time    : {raw_sql_time(app):.1f} ms")

    # 2) Same workload under cProfile
    profiler = cProfile.Profile()
    profiler.enable()
    for _ in range(3):
        client.get("/jobs", headers=headers)
    profiler.disable()

    # pretty-print: top functions overall
    s = io.StringIO()
    ps = pstats_mod.Stats(profiler, stream=s)
    ps.sort_stats("tottime").print_stats(15)
    print("=== cProfile: top 15 functions by time spent INSIDE them (tottime) ===")
    print(s.getvalue())

    # pretty-print: only frames from our own api-service/app.py
    print("=== cProfile: frames from OUR code (api-service/app.py) ===")
    rows = []
    our_app = os.path.join(os.path.dirname(os.path.abspath(__file__)), "app.py")
    for (filename, line, funcname), stats in ps.stats.items():
        if os.path.abspath(filename) == our_app:
            cc, nc, tt, ct, callers = stats
            rows.append((tt, ct, nc, funcname, line))
    rows.sort(reverse=True)
    print(f"{'tottime(ms)':>12} {'cumtime(ms)':>12} {'calls':>7}  function")
    for tt, ct, nc, funcname, line in rows:
        print(f"{tt*1000:12.2f} {ct*1000:12.2f} {nc:7d}  {funcname}  (app.py:{line})")


if __name__ == "__main__":
    main()
