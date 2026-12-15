CREATE TABLE ff_line(uid uuid PRIMARY KEY REFERENCES ff_users, identity_hash text UNIQUE, pin text UNIQUE, expires timestamptz, course uuid REFERENCES ff_courses);
CREATE TABLE ff_events(id text PRIMARY KEY, seen timestamptz DEFAULT now());
