CREATE TABLE ff_uploads(id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES ff_users,course uuid NOT NULL REFERENCES ff_courses, size integer NOT NULL CHECK(size BETWEEN 1 AND 536870912),title text NOT NULL,created timestamptz DEFAULT now(),video text UNIQUE REFERENCES ff_videos,mime text);
CREATE TABLE ff_parts(upload uuid REFERENCES ff_uploads ON DELETE CASCADE,part integer CHECK(part BETWEEN 0 AND 127),bytes bytea NOT NULL CHECK(octet_length(bytes) BETWEEN 1 AND 4194304),PRIMARY KEY(upload,part));
CREATE TABLE ff_learning(student uuid REFERENCES ff_users,course uuid,video text,position real NOT NULL,duration real NOT NULL,watched integer[] NOT NULL,updated timestamptz DEFAULT now(),PRIMARY KEY(student,course,video),FOREIGN KEY(course,video) REFERENCES ff_course_videos);
ALTER TABLE ff_questions ADD COLUMN embedding vector(768);
CREATE TABLE ff_preferences(key text PRIMARY KEY, enabled boolean NOT NULL);
INSERT INTO ff_preferences VALUES('ai',true),('line',true);
