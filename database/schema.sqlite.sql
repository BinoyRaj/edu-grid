-- ════════════════════════════════════════════════════════════════════
-- Edu-Grid LMS — SQLite schema (local development / E2E runs)
-- Mirrors database/schema.sql (MySQL) table-for-table:
--   ENUM -> TEXT + CHECK, BOOLEAN -> INTEGER (0/1), inline INDEX -> CREATE INDEX.
-- ════════════════════════════════════════════════════════════════════
PRAGMA foreign_keys = ON;

CREATE TABLE institutions (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    subdomain VARCHAR(100) NOT NULL UNIQUE,
    logo_url VARCHAR(500) NULL,
    plan_tier TEXT DEFAULT 'STARTER' CHECK (plan_tier IN ('STARTER', 'GROWTH', 'ENTERPRISE')),
    is_assignments_enabled INTEGER DEFAULT 0,
    is_fees_enabled INTEGER DEFAULT 0,
    is_library_enabled INTEGER DEFAULT 0,
    is_transport_enabled INTEGER DEFAULT 0,
    is_hostel_enabled INTEGER DEFAULT 0,
    is_notices_enabled INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE academic_years (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    name VARCHAR(50) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (institution_id, name),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_ay_inst ON academic_years (institution_id);

CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('GLOBAL_ADMIN', 'ADMIN', 'FACULTY', 'LIBRARIAN', 'ACCOUNTANT', 'TRANSPORT_ADMIN', 'HOSTEL_WARDEN', 'STUDENT', 'PARENT')),
    avatar_url VARCHAR(500) NULL,
    must_change_password INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_users_inst ON users (institution_id);

CREATE TABLE departments (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(50) NOT NULL,
    kind VARCHAR(12) NOT NULL DEFAULT 'DEPARTMENT', -- DEPARTMENT (subject group) | GRADE (LKG … 12)
    stage VARCHAR(20) NULL,       -- grades only: PRE_PRIMARY | PRIMARY | MIDDLE | SECONDARY | SENIOR_SECONDARY
    sort_order INT NOT NULL DEFAULT 0, -- grades only: LKG=1, UKG=2, Grade 1=3 … Grade 12=14
    UNIQUE (institution_id, code),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_dept_inst ON departments (institution_id);

CREATE TABLE parent_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    phone_number VARCHAR(30) NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE faculty_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    department_id VARCHAR(36) NOT NULL,
    employee_id VARCHAR(100) NOT NULL UNIQUE,
    date_of_birth DATE NULL,
    phone_number VARCHAR(30) NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE student_profiles (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL UNIQUE,
    parent_id VARCHAR(36) NULL,
    department_id VARCHAR(36) NOT NULL,
    enrollment_number VARCHAR(100) NOT NULL UNIQUE,
    batch VARCHAR(50) NULL,
    date_of_birth DATE NULL,
    gender TEXT NULL CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
    blood_group VARCHAR(10) NULL,
    address TEXT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (parent_id) REFERENCES parent_profiles(id) ON DELETE SET NULL,
    FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE subjects (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    department_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(50) NOT NULL,
    credits INT DEFAULT 3,
    UNIQUE (institution_id, code),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id)
);
CREATE INDEX idx_subj_inst ON subjects (institution_id);

-- Senior-secondary streams (Science, Commerce, Humanities …); a Grade 11/12 section belongs to one.
CREATE TABLE streams (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) NOT NULL,
    UNIQUE (institution_id, code),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);

-- A section is one group of students in a grade for a year (e.g. Grade 10 · A): it has a class
-- teacher and a fixed home room. Subject classes (class_sections) hang off it via section_id.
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
    UNIQUE (academic_year_id, department_id, name),
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (stream_id) REFERENCES streams(id) ON DELETE SET NULL,
    FOREIGN KEY (class_teacher_id) REFERENCES faculty_profiles(id) ON DELETE SET NULL
);
CREATE INDEX idx_stream_inst ON streams (institution_id);
CREATE INDEX idx_section_inst_year ON sections (institution_id, academic_year_id);

CREATE TABLE class_sections (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    academic_year_id VARCHAR(36) NOT NULL,
    department_id VARCHAR(36) NOT NULL,
    subject_id VARCHAR(36) NOT NULL,
    faculty_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    section_id VARCHAR(36) NULL REFERENCES sections(id) ON DELETE SET NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (subject_id) REFERENCES subjects(id),
    FOREIGN KEY (faculty_id) REFERENCES faculty_profiles(id) ON DELETE SET NULL
);
CREATE INDEX idx_cs_inst_year ON class_sections (institution_id, academic_year_id);
CREATE INDEX idx_cs_section ON class_sections (section_id);

CREATE TABLE enrollments (
    id VARCHAR(36) PRIMARY KEY,
    student_id VARCHAR(36) NOT NULL,
    class_id VARCHAR(36) NOT NULL,
    enrolled_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (student_id, class_id),
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (class_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE TABLE attendance (
    id VARCHAR(36) PRIMARY KEY,
    student_id VARCHAR(36) NOT NULL,
    class_id VARCHAR(36) NOT NULL,
    date DATE NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')),
    UNIQUE (student_id, class_id, date),
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (class_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE TABLE exams (
    id VARCHAR(36) PRIMARY KEY,
    class_id VARCHAR(36) NOT NULL,
    name VARCHAR(255) NOT NULL,
    exam_date DATE NOT NULL,
    max_marks INT NOT NULL,
    FOREIGN KEY (class_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE TABLE marks (
    id VARCHAR(36) PRIMARY KEY,
    exam_id VARCHAR(36) NOT NULL,
    student_id VARCHAR(36) NOT NULL,
    marks_obtained DECIMAL(6,2) NOT NULL,
    UNIQUE (exam_id, student_id),
    FOREIGN KEY (exam_id) REFERENCES exams(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE TABLE schedules (
    id VARCHAR(36) PRIMARY KEY,
    class_id VARCHAR(36) NOT NULL,
    day_of_week TEXT NOT NULL CHECK (day_of_week IN ('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY')),
    start_time VARCHAR(10) NOT NULL,
    end_time VARCHAR(10) NOT NULL,
    room VARCHAR(50) NULL,
    FOREIGN KEY (class_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE TABLE assignments (
    id VARCHAR(36) PRIMARY KEY,
    class_id VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    due_date DATETIME NOT NULL,
    file_url VARCHAR(500) NULL,
    FOREIGN KEY (class_id) REFERENCES class_sections(id) ON DELETE CASCADE
);

CREATE TABLE api_tokens (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_token_user ON api_tokens (user_id);

CREATE TABLE notices (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    created_by VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    target_role TEXT DEFAULT 'ALL' CHECK (target_role IN ('ALL', 'FACULTY', 'STUDENT', 'PARENT')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX idx_notices_inst ON notices (institution_id);

-- ── Add-On Modules (Feature-Flagged per Institution) ──

CREATE TABLE fee_invoices (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    student_id VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    due_date DATE NOT NULL,
    status TEXT DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'OVERDUE')),
    paid_at DATETIME NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);
CREATE INDEX idx_fee_inst ON fee_invoices (institution_id);

CREATE TABLE books (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    author VARCHAR(255) NOT NULL,
    isbn VARCHAR(50) NULL,
    total_copies INT DEFAULT 1,
    available_copies INT DEFAULT 1,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_books_inst ON books (institution_id);

CREATE TABLE book_issues (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    book_id VARCHAR(36) NOT NULL,
    student_id VARCHAR(36) NOT NULL,
    issued_by VARCHAR(36) NOT NULL,
    issued_at DATE NOT NULL,
    due_date DATE NOT NULL,
    returned_at DATE NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE,
    FOREIGN KEY (issued_by) REFERENCES users(id)
);
CREATE INDEX idx_issue_inst ON book_issues (institution_id);

CREATE TABLE transport_routes (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    bus_number VARCHAR(50) NOT NULL,
    route_name VARCHAR(255) NOT NULL,
    driver_name VARCHAR(255) NOT NULL,
    driver_phone VARCHAR(30) NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_trans_inst ON transport_routes (institution_id);

CREATE TABLE transport_allocations (
    id VARCHAR(36) PRIMARY KEY,
    route_id VARCHAR(36) NOT NULL,
    student_id VARCHAR(36) NOT NULL UNIQUE,
    stop_name VARCHAR(255) NOT NULL,
    pickup_time VARCHAR(20) NOT NULL,
    FOREIGN KEY (route_id) REFERENCES transport_routes(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE TABLE hostel_rooms (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    building_name VARCHAR(100) NOT NULL,
    room_number VARCHAR(50) NOT NULL,
    capacity INT DEFAULT 2,
    warden_name VARCHAR(255) NULL,
    warden_phone VARCHAR(30) NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_hostel_inst ON hostel_rooms (institution_id);

CREATE TABLE hostel_allocations (
    id VARCHAR(36) PRIMARY KEY,
    room_id VARCHAR(36) NOT NULL,
    student_id VARCHAR(36) NOT NULL UNIQUE,
    FOREIGN KEY (room_id) REFERENCES hostel_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES student_profiles(id) ON DELETE CASCADE
);

CREATE TABLE hostel_mess_menu (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    day_of_week TEXT NOT NULL CHECK (day_of_week IN ('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY')),
    meal_type TEXT NOT NULL CHECK (meal_type IN ('BREAKFAST', 'LUNCH', 'SNACKS', 'DINNER')),
    timings VARCHAR(50) NOT NULL,
    menu_items TEXT NOT NULL,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_mess_inst ON hostel_mess_menu (institution_id);

-- ── Supporting table (LLD §8.2.4 brute-force protection) ──
CREATE TABLE login_attempts (
    id VARCHAR(36) PRIMARY KEY,
    ip_address VARCHAR(45) NOT NULL,
    email VARCHAR(255) NOT NULL,
    attempted_at DATETIME NOT NULL
);
CREATE INDEX idx_login_attempts ON login_attempts (ip_address, email, attempted_at);

-- ── Academic calendar (holidays, vacations, exam windows, events; optionally per grade) ──
CREATE TABLE calendar_events (
    id VARCHAR(36) PRIMARY KEY,
    institution_id VARCHAR(36) NOT NULL,
    academic_year_id VARCHAR(36) NOT NULL,
    department_id VARCHAR(36) NULL, -- NULL = whole school; set = one grade (department)
    type TEXT CHECK (type IN ('HOLIDAY','VACATION','EXAM_PERIOD','EVENT','SPECIAL_WORKING_DAY')) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    classes_held INTEGER DEFAULT 0, -- HOLIDAY/VACATION on which classes are nevertheless scheduled
    created_by VARCHAR(36) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE,
    FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
);

CREATE TABLE calendar_settings (
    institution_id VARCHAR(36) PRIMARY KEY,
    saturday_rule VARCHAR(12) NOT NULL DEFAULT 'ALTERNATE', -- ALTERNATE | ALL_OFF | ALL_WORKING
    first_off_saturday DATE NULL, -- anchor: this Saturday is off, then every other one
    block_attendance_when_closed INTEGER DEFAULT 1, -- weekly-off days (Sun / off Saturdays)
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE CASCADE
);
CREATE INDEX idx_cal_inst_year ON calendar_events (institution_id, academic_year_id, start_date);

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

-- Applied incremental migrations (database/migrations/*); a fresh install marks them all applied.
CREATE TABLE schema_migrations (
    id VARCHAR(100) PRIMARY KEY,
    applied_at TEXT DEFAULT CURRENT_TIMESTAMP
);
