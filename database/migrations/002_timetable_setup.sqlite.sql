-- 002 · Bell schedules per stage, grade subject templates, timetable settings (Phases C–D).

-- Bell schedule: the periods of a school day, per stage (KG runs a half day).
CREATE TABLE bell_periods (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    stage VARCHAR(20) NOT NULL,          -- PRE_PRIMARY | PRIMARY | MIDDLE | SECONDARY | SENIOR_SECONDARY
    period_no INT NOT NULL,              -- 1, 2, 3 …
    label VARCHAR(30) NULL,              -- optional, e.g. 'Assembly'
    start_time VARCHAR(10) NOT NULL,
    end_time VARCHAR(10) NOT NULL,
    UNIQUE (institution_id, stage, period_no),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

-- Subject template per grade (and stream for 11–12): which subjects a section studies and how often.
CREATE TABLE grade_subjects (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    department_id VARCHAR(36) NOT NULL,  -- the grade
    stream_id VARCHAR(36) NULL,          -- NULL = every section of the grade
    subject_id VARCHAR(36) NOT NULL,
    periods_per_week INT NOT NULL DEFAULT 1,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE,
    FOREIGN KEY (stream_id) REFERENCES streams(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
);

CREATE TABLE timetable_settings (
    institution_id VARCHAR(36) PRIMARY KEY,
    max_teacher_periods INT NOT NULL DEFAULT 30, -- weekly load limit flagged by the setup checks
    include_saturday INTEGER DEFAULT 0,                        -- timetable grids show a Saturday column
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_gs_grade ON grade_subjects (department_id);
