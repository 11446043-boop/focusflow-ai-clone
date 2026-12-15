CREATE TABLE ff_scripts(id bigserial PRIMARY KEY,course uuid REFERENCES ff_courses, author uuid REFERENCES ff_users,title text NOT NULL, duration integer CHECK(duration IN (30,60,90)), body text NOT NULL, created timestamptz DEFAULT now());
CREATE INDEX ff_versions ON ff_scripts(course,id DESC);
