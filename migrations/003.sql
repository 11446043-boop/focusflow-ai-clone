CREATE TABLE ff_courses (
 id uuid PRIMARY KEY, name text NOT NULL, code text UNIQUE NOT NULL,
 cover text NOT NULL, description text NOT NULL, year integer NOT NULL, term text NOT NULL,
 category text NOT NULL, schedule text NOT NULL, location text NOT NULL,
 published boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ff_course_teachers (
 course uuid PRIMARY KEY REFERENCES ff_courses, teacher uuid NOT NULL REFERENCES ff_users
);
CREATE INDEX ff_teacher_courses ON ff_course_teachers(teacher);
CREATE TABLE ff_enrollments (
 course uuid REFERENCES ff_courses, student uuid REFERENCES ff_users,
 status text NOT NULL CHECK(status IN ('active','pending','removed','rejected')),
 changed timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(course,student)
);
CREATE INDEX ff_student_courses ON ff_enrollments(student,status);
CREATE TABLE ff_chapters (
 id uuid PRIMARY KEY, course uuid NOT NULL REFERENCES ff_courses,
 title text NOT NULL, position integer NOT NULL, hidden boolean NOT NULL DEFAULT false,
 UNIQUE(course,id)
);
CREATE TABLE ff_course_videos (
 course uuid REFERENCES ff_courses, video text REFERENCES ff_videos,
 chapter uuid, PRIMARY KEY(course,video),
 FOREIGN KEY(course,chapter) REFERENCES ff_chapters(course,id)
);
CREATE INDEX ff_video_courses ON ff_course_videos(video);
CREATE TABLE ff_announcements (
 id uuid PRIMARY KEY, course uuid NOT NULL REFERENCES ff_courses,
 title text NOT NULL, body text NOT NULL, posted timestamptz NOT NULL DEFAULT now(),
 hidden boolean NOT NULL DEFAULT false
);
CREATE INDEX ff_announcements_by_course ON ff_announcements(course,posted);
CREATE TABLE ff_course_invites (
 course uuid PRIMARY KEY REFERENCES ff_courses, digest text UNIQUE NOT NULL,
 expires timestamptz NOT NULL, quota int NOT NULL CHECK(quota>0),
 uses int NOT NULL DEFAULT 0 CHECK(uses>=0 AND uses<=quota),
 enabled boolean NOT NULL DEFAULT true, approval boolean NOT NULL
);
CREATE TABLE ff_course_log (
 id bigserial PRIMARY KEY, course uuid NOT NULL REFERENCES ff_courses,
 actor uuid NOT NULL REFERENCES ff_users, action text NOT NULL, happened timestamptz DEFAULT now()
);
CREATE INDEX ff_log_by_course ON ff_course_log(course,id);
