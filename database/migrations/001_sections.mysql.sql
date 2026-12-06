-- 001 · Grades, sections & streams (Classes & Timetable reorganisation, Phase A).
-- Applied automatically by `php database/install.php` on a database that already has the schema.
-- Existing classes keep section_id NULL; organise them with  php database/tools/backfill-sections.php

ALTER TABLE departments ADD COLUMN kind VARCHAR(12) NOT NULL DEFAULT 'DEPARTMENT';
ALTER TABLE departments ADD COLUMN stage VARCHAR(20) NULL;
ALTER TABLE departments ADD COLUMN sort_order INT NOT NULL DEFAULT 0;

CREATE TABLE streams (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) NOT NULL,
    UNIQUE KEY uq_stream_code (institution_id, code), INDEX idx_stream_inst (institution_id),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

CREATE TABLE sections (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    academic_year_id VARCHAR(36) NOT NULL,
    department_id VARCHAR(36) NOT NULL,      -- the grade (departments.kind = 'GRADE')
    name VARCHAR(20) NOT NULL,               -- section letter / label: 'A', 'B' …
    stream_id VARCHAR(36) NULL,              -- senior secondary only
    class_teacher_id VARCHAR(36) NULL,       -- faculty_profiles.id
    home_room VARCHAR(50) NULL,
    capacity INT NULL,
    UNIQUE KEY uq_section (academic_year_id, department_id, name),
    INDEX idx_section_inst_year (institution_id, academic_year_id),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (stream_id) REFERENCES streams(id) ON DELETE SET NULL,
    FOREIGN KEY (class_teacher_id) REFERENCES faculty_profiles(id) ON DELETE SET NULL
);

ALTER TABLE class_sections ADD COLUMN section_id VARCHAR(36) NULL;
ALTER TABLE class_sections ADD INDEX idx_cs_section (section_id);
ALTER TABLE class_sections ADD CONSTRAINT fk_cs_section FOREIGN KEY (section_id) REFERENCES sections(id) ON DELETE SET NULL;
