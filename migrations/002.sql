CREATE TABLE ff_users (
 id uuid PRIMARY KEY,
 name text NOT NULL,
 email text UNIQUE NOT NULL,
 code text UNIQUE NOT NULL,
 password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('student','teacher','admin')),
 review text NOT NULL CHECK(review IN ('none','pending','approved','rejected')),
 active boolean NOT NULL DEFAULT true,
 failures int NOT NULL DEFAULT 0,
 locked_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (role <> 'teacher' OR review='approved')
);
CREATE TABLE ff_sessions (
 digest text PRIMARY KEY,
 uid uuid NOT NULL REFERENCES ff_users,
 expires timestamptz NOT NULL
);
CREATE INDEX ff_sessions_user ON ff_sessions(uid);
CREATE TABLE ff_resets (
 uid uuid PRIMARY KEY REFERENCES ff_users,
 digest text UNIQUE NOT NULL,
 expires timestamptz NOT NULL
);
CREATE TABLE ff_audit (
 id bigserial PRIMARY KEY,
 actor uuid REFERENCES ff_users,
 target uuid REFERENCES ff_users,
 action text NOT NULL,
 happened timestamptz DEFAULT now()
);
