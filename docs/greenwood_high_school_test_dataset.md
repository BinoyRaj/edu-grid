# Greenwood High School (`SCH-001`) — Complete School Management Test Dataset

This document provides a complete, conflict-free test dataset for **Greenwood High School** (`SCH-001`), covering 3 standards (`10th`, `11th`, `12th`), 9 classes (`A`, `B`, `C` per standard), 90 unique students, 6 subjects, 5 teachers, a collision-free weekly timetable, homework records, attendance logs, a term-end exam schedule with invigilation duties, and previous mid-term exam results.

> **Built-In Scheduling & Invigilation Constraints:**
> 1. **Timetable:** With **9 classes** and **5 teachers**, at most **5 classes** can attend faculty-led lectures in any single period. The remaining 4 classes per period are scheduled into non-faculty slots (`Lab`, `Lib`, `Study`, `PE`). Because there are **6 subjects** and **5 teachers**, `TCH-05` handles two subjects (`ENG` and `ECON`).
> 2. **Invigilation:** With **90 students** and **5 teachers**, students are grouped into **5 Exam Halls (18 students per hall)** using mixed-standard seating (6 students each from 10th, 11th, and 12th) to prevent cheating and assign exactly 1 teacher per hall with zero clashes.

---

## 1. School Profile, Subjects & Faculty

### School Details

* **School ID:** `SCH-001`
* **School Name:** Greenwood High School
* **Academic Year:** 2026–2027
* **Reference Date:** 2026-12-06
* **Domain:** `greenwoodschool.edu`

### Subjects (6)

| Subject ID | Code | Subject Name | Weekly Target (per Class) | Assigned Teacher |
| :--- | :--- | :--- | :--- | :--- |
| `SUB-01` | `MATH` | Mathematics | 3–4 periods | `TCH-01` |
| `SUB-02` | `PHY` | Physics | 3–4 periods | `TCH-02` |
| `SUB-03` | `CHEM` | Chemistry | 3–4 periods | `TCH-03` |
| `SUB-04` | `CS` | Computer Science | 3–4 periods | `TCH-04` |
| `SUB-05` | `ENG` | English | 1–2 periods | `TCH-05` |
| `SUB-06` | `ECON` | Economics | 1–2 periods | `TCH-05` |

### Teachers (5)

| Teacher ID | Full Name | Email | Subjects Taught | Homeroom / Coordinator Role | Max Load (Periods/Wk) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TCH-01` | Dr. Rajesh Menon | `r.menon@greenwoodschool.edu` | `MATH` | 10th Standard Lead (`10A`, `10B`, `10C`) | 30 |
| `TCH-02` | Meera Krishnan | `m.krishnan@greenwoodschool.edu` | `PHY` | 11th Standard Lead (`11A`, `11B`, `11C`) | 30 |
| `TCH-03` | Arvind Deshmukh | `a.deshmukh@greenwoodschool.edu` | `CHEM` | 12th Standard Lead (`12A`, `12B`, `12C`) | 30 |
| `TCH-04` | Sneha Kulkarni | `s.kulkarni@greenwoodschool.edu` | `CS` | IT & Lab Coordinator | 30 |
| `TCH-05` | Daniel Thomas | `d.thomas@greenwoodschool.edu` | `ENG`, `ECON` | Humanities & Exam Coordinator | 30 |

---

## 2. Student Roster (9 Classes × 10 Students = 90 Students)

### 10th Standard (`10A`, `10B`, `10C`)

| Roll | 10A (`CLS-10A`) | 10B (`CLS-10B`) | 10C (`CLS-10C`) |
| :--- | :--- | :--- | :--- |
| `01` | `STU-10A-01` Aarav Sharma | `STU-10B-01` Ishaan Verma | `STU-10C-01` Kabir Malhotra |
| `02` | `STU-10A-02` Diya Nair | `STU-10B-02` Ananya Rao | `STU-10C-02` Meera Joshi |
| `03` | `STU-10A-03` Rohan Patel | `STU-10B-03` Vivaan Gupta | `STU-10C-03` Aditya Pillai |
| `04` | `STU-10A-04` Kavya Iyer | `STU-10B-04` Saanvi Reddy | `STU-10C-04` Nisha Kapoor |
| `05` | `STU-10A-05` Devansh Singh | `STU-10B-05` Arjun Mehta | `STU-10C-05` Siddharth Das |
| `06` | `STU-10A-06` Priya Menon | `STU-10B-06` Riya Chawla | `STU-10C-06` Tanvi Bhatia |
| `07` | `STU-10A-07` Karthik Subramanian | `STU-10B-07` Pranav Kulkarni | `STU-10C-07` Varun Shetty |
| `08` | `STU-10A-08` Shruti Hegde | `STU-10B-08` Aditi Deshpande | `STU-10C-08` Pooja Nambiar |
| `09` | `STU-10A-09` Nikhil Bansal | `STU-10B-09` Harshvardhan Jain | `STU-10C-09` Omkar Pawar |
| `10` | `STU-10A-10` Sneha Thomas | `STU-10B-10` Rhea Mathew | `STU-10C-10` Maya George |

### 11th Standard (`11A`, `11B`, `11C`)

| Roll | 11A (`CLS-11A`) | 11B (`CLS-11B`) | 11C (`CLS-11C`) |
| :--- | :--- | :--- | :--- |
| `01` | `STU-11A-01` Reyansh Khanna | `STU-11B-01` Dhruv Agarwal | `STU-11C-01` Yashwant Sinha |
| `02` | `STU-11A-02` Aishwarya Nair | `STU-11B-02` Kritika Bose | `STU-11C-02` Bhavna Choudhary |
| `03` | `STU-11A-03` Manav Tiwari | `STU-11B-03` Shaurya Saxena | `STU-11C-03` Ritvik Chatterjee |
| `04` | `STU-11A-04` Nandini Varma | `STU-11B-04` Ishita Ghosh | `STU-11C-04` Simran Kaur |
| `05` | `STU-11A-05` Abhishek Dubey | `STU-11B-05` Pranay Mishra | `STU-11C-05` Tarun Bhardwaj |
| `06` | `STU-11A-06` Divya Sreenivas | `STU-11B-06` Swati Gokhale | `STU-11C-06` Pallavi Kulkarni |
| `07` | `STU-11A-07` Kunal Rawat | `STU-11B-07` Gaurav Thakur | `STU-11C-07` Akash Srivastava |
| `08` | `STU-11A-08` Lavanya Sundaram | `STU-11B-08` Madhuri Kamath | `STU-11C-08` Rekha Krishnan |
| `09` | `STU-11A-09` Sahil Aggarwal | `STU-11B-09` Tejas Patwardhan | `STU-11C-09` Chirag Solanki |
| `10` | `STU-11A-10` Hannah Joseph | `STU-11B-10` Grace Varghese | `STU-11C-10` Claire D'Souza |

### 12th Standard (`12A`, `12B`, `12C`)

| Roll | 12A (`CLS-12A`) | 12B (`CLS-12B`) | 12C (`CLS-12C`) |
| :--- | :--- | :--- | :--- |
| `01` | `STU-12A-01` Vedant Joshi | `STU-12B-01` Samarjeet Gill | `STU-12C-01` Raghavendra Rao |
| `02` | `STU-12A-02` Tara Menon | `STU-12B-02` Zoya Siddiqui | `STU-12C-02` Anjali Nair |
| `03` | `STU-12A-03` Aryan Sengupta | `STU-12B-03` Farhan Qureshi | `STU-12C-03` Vikramaditya Sen |
| `04` | `STU-12A-04` Gayatri Bhatt | `STU-12B-04` Sana Mirza | `STU-12C-04` Deepika Hegde |
| `05` | `STU-12A-05` Harishankar Iyer | `STU-12B-05` Imran Sheikh | `STU-12C-05` Naveen Kumar |
| `06` | `STU-12A-06` Roshni Pillai | `STU-12B-06` Fatima Khan | `STU-12C-06` Shreya Banerjee |
| `07` | `STU-12A-07` Prateek Mahajan | `STU-12B-07` Danish Ali | `STU-12C-07` Vishal Deshmukh |
| `08` | `STU-12A-08` Malavika Menon | `STU-12B-08` Ayesha Begum | `STU-12C-08` Vidya Balan |
| `09` | `STU-12A-09` Suryansh Pandey | `STU-12B-09` Bilal Ahmed | `STU-12C-09` Ashwin Raj |
| `10` | `STU-12A-10` Elena Kurian | `STU-12B-10` Sara Abraham | `STU-12C-10` Rachel Philip |

---

## 3. Master Weekly Timetable (Zero Teacher Clashes)

* **Timings:** `P1` 08:30–09:20 | `P2` 09:20–10:10 | `P3` 10:30–11:20 *(after 20m break)* | `P4` 11:20–12:10 | `P5` 13:00–13:50 *(after 50m lunch)* | `P6` 13:50–14:40
* **Teacher Legend:** `T1`=MATH, `T2`=PHY, `T3`=CHEM, `T4`=CS, `T5`=ENG/ECON.
* **Verification Rule:** Each row contains `T1`, `T2`, `T3`, `T4`, and `T5` **exactly once**.

| Day | Period | 10A | 10B | 10C | 11A | 11B | 11C | 12A | 12B | 12C |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Mon** | P1 | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study | PE |
| **Mon** | P2 | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study |
| **Mon** | P3 | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib |
| **Mon** | P4 | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab |
| **Mon** | P5 | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) |
| **Mon** | P6 | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) |
| **Tue** | P1 | CS (T4) | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) |
| **Tue** | P2 | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) |
| **Tue** | P3 | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) |
| **Tue** | P4 | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study | PE |
| **Tue** | P5 | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study |
| **Tue** | P6 | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib |
| **Wed** | P1 | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab |
| **Wed** | P2 | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) |
| **Wed** | P3 | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) |
| **Wed** | P4 | CS (T4) | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) |
| **Wed** | P5 | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) |
| **Wed** | P6 | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) |
| **Thu** | P1 | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study | PE |
| **Thu** | P2 | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study |
| **Thu** | P3 | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib |
| **Thu** | P4 | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab |
| **Thu** | P5 | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) |
| **Thu** | P6 | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) |
| **Fri** | P1 | CS (T4) | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) |
| **Fri** | P2 | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study | PE | MATH (T1) | PHY (T2) |
| **Fri** | P3 | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study | PE | MATH (T1) |
| **Fri** | P4 | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib | Study | PE |
| **Fri** | P5 | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ENG (T5) | Lab | Lib | Study |
| **Fri** | P6 | Study | PE | MATH (T1) | PHY (T2) | CHEM (T3) | CS (T4) | ECON (T5) | Lab | Lib |

---

## 4. Homework & Assignments Test Dataset

Reference date: **2026-12-06**. Includes mixed states (`Graded`, `Submitted`, `Pending`, `Late`, `Overdue`) across all 3 standards and 6 subjects.

| HW ID | Class | Subject | Teacher | Assignment Title | Assigned | Due Date | Max Marks | Status Breakdown (10 Students) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `HW-101` | `10A` | `MATH` | `TCH-01` | Quadratic Equations Worksheet | 2026-11-30 | 2026-12-04 | 20 | 8 Graded, 1 Late, 1 Overdue |
| `HW-102` | `10B` | `PHY` | `TCH-02` | Ohm's Law Circuit Diagram | 2026-12-01 | 2026-12-07 | 15 | 6 Submitted, 4 Pending |
| `HW-103` | `10C` | `CHEM` | `TCH-03` | Balancing Redox Equations | 2026-12-02 | 2026-12-08 | 20 | 4 Submitted, 6 Pending |
| `HW-104` | `11A` | `CS` | `TCH-04` | Python Recursion & Sorting Lab | 2026-11-28 | 2026-12-05 | 25 | 9 Graded, 1 Overdue |
| `HW-105` | `11B` | `ENG` | `TCH-05` | Critical Essay: Modern Drama | 2026-12-01 | 2026-12-09 | 20 | 3 Submitted, 7 Pending |
| `HW-106` | `11C` | `ECON` | `TCH-05` | Elasticity of Demand Case Study | 2026-12-03 | 2026-12-10 | 20 | 2 Submitted, 8 Pending |
| `HW-107` | `12A` | `MATH` | `TCH-01` | Definite Integrals Problem Set | 2026-11-29 | 2026-12-04 | 30 | 10 Graded (Avg: 25.4/30) |
| `HW-108` | `12B` | `PHY` | `TCH-02` | Electromagnetic Induction Derivations | 2026-12-02 | 2026-12-07 | 25 | 7 Submitted, 3 Pending |
| `HW-109` | `12C` | `CS` | `TCH-04` | SQL Joins & Normalization Schema | 2026-12-01 | 2026-12-08 | 25 | 5 Submitted, 5 Pending |

### Sample Student-Level Submission Log (`HW-101` — Class `10A`)

| Student ID | Name | Submitted At | Status | Score | Remarks |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `STU-10A-01` | Aarav Sharma | 2026-12-03 18:10 | `Graded` | 19 / 20 | Minor sign error in Q4 |
| `STU-10A-02` | Diya Nair | 2026-12-03 19:45 | `Graded` | 20 / 20 | Complete |
| `STU-10A-03` | Rohan Patel | 2026-12-04 16:20 | `Graded` | 16 / 20 | Review discriminant steps |
| `STU-10A-04` | Kavya Iyer | 2026-12-04 17:05 | `Graded` | 18 / 20 | Good work |
| `STU-10A-05` | Devansh Singh | 2026-12-05 09:15 | `Late` | 14 / 20 | -2 late penalty applied |
| `STU-10A-06` | Priya Menon | 2026-12-04 14:30 | `Graded` | 20 / 20 | Complete |
| `STU-10A-07` | Karthik Subramanian | 2026-12-04 15:50 | `Graded` | 17 / 20 | Show intermediate steps |
| `STU-10A-08` | Shruti Hegde | 2026-12-04 11:00 | `Graded` | 19 / 20 | Complete |
| `STU-10A-09` | Nikhil Bansal | — | `Overdue` | 0 / 20 | Parent notification triggered |
| `STU-10A-10` | Sneha Thomas | 2026-12-04 12:40 | `Graded` | 18 / 20 | Good work |

---

## 5. Attendance Records (Week of Nov 30 – Dec 4, 2026)

Codes: `P` = Present, `A` = Absent (Unexcused), `L` = Late, `E` = Excused (Medical/Official).

### Detailed Daily Log Sample — Class `10A`

| Student ID | Name | Mon 11/30 | Tue 12/01 | Wed 12/02 | Thu 12/03 | Fri 12/04 | Attendance % | Flag |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `STU-10A-01` | Aarav Sharma | P | P | P | P | P | 100% | — |
| `STU-10A-02` | Diya Nair | P | P | P | P | P | 100% | — |
| `STU-10A-03` | Rohan Patel | P | L | P | P | P | 100% | 1 Late |
| `STU-10A-04` | Kavya Iyer | P | P | E | E | P | 100% *(Excused)* | Medical Note |
| `STU-10A-05` | Devansh Singh | P | A | A | P | P | 60% | Low Attendance Alert |
| `STU-10A-06` | Priya Menon | P | P | P | P | P | 100% | — |
| `STU-10A-07` | Karthik Subramanian | P | P | P | L | P | 100% | 1 Late |
| `STU-10A-08` | Shruti Hegde | P | P | P | P | P | 100% | — |
| `STU-10A-09` | Nikhil Bansal | A | A | A | P | A | 20% | Critical Alert (< 75%) |
| `STU-10A-10` | Sneha Thomas | P | P | P | P | P | 100% | — |

### School-Wide Weekly Attendance Summary (All 9 Classes)

| Class | Total Students | Student-Days (5d) | Present (`P`) | Late (`L`) | Excused (`E`) | Absent (`A`) | Class Avg % | Below 75% Count |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `10A` | 10 | 50 | 40 | 2 | 2 | 6 | 88.0% | 2 |
| `10B` | 10 | 50 | 45 | 1 | 1 | 3 | 94.0% | 0 |
| `10C` | 10 | 50 | 43 | 2 | 0 | 5 | 90.0% | 1 |
| `11A` | 10 | 50 | 46 | 1 | 1 | 2 | 96.0% | 0 |
| `11B` | 10 | 50 | 42 | 3 | 1 | 4 | 92.0% | 1 |
| `11C` | 10 | 50 | 44 | 0 | 2 | 4 | 92.0% | 0 |
| `12A` | 10 | 50 | 47 | 1 | 1 | 1 | 98.0% | 0 |
| `12B` | 10 | 50 | 41 | 2 | 2 | 5 | 90.0% | 1 |
| `12C` | 10 | 50 | 45 | 1 | 0 | 4 | 92.0% | 0 |
| **Total** | **90** | **450** | **393** | **13** | **10** | **34** | **92.4%** | **5** |

---

## 6. Exam Hall Seating Allocation (90 Students ÷ 5 Halls)

| Hall ID | Room | Capacity | 10th Std (6) | 11th Std (6) | 12th Std (6) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `HALL-01` | Room 101 | 18 | `10A` (01–06) | `11A` (01–06) | `12A` (01–06) |
| `HALL-02` | Room 102 | 18 | `10A` (07–10), `10B` (01–02) | `11A` (07–10), `11B` (01–02) | `12A` (07–10), `12B` (01–02) |
| `HALL-03` | Room 103 | 18 | `10B` (03–08) | `11B` (03–08) | `12B` (03–08) |
| `HALL-04` | Room 201 | 18 | `10B` (09–10), `10C` (01–04) | `11B` (09–10), `11C` (01–04) | `12B` (09–10), `12C` (01–04) |
| `HALL-05` | Room 202 | 18 | `10C` (05–10) | `11C` (05–10) | `12C` (05–10) |

---

## 7. Term-End Exam Schedule & Invigilation Roster (Dec 14–19, 2026)

* **Exam Timing:** 09:00 – 12:00 (3 hours) | **Max Marks:** 100 per subject | **Pass Mark:** 40
* **Rotation Rule:** Teachers rotate halls daily so no teacher invigilates the same hall on consecutive days. Each teacher logs **6 duties (18 hours total)**.

| Exam ID | Date | Day | Subject | `HALL-01` | `HALL-02` | `HALL-03` | `HALL-04` | `HALL-05` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `EXM-01` | 2026-12-14 | Mon | `MATH` | `TCH-02` (Meera) | `TCH-03` (Arvind) | `TCH-04` (Sneha) | `TCH-05` (Daniel) | `TCH-01` (Rajesh) |
| `EXM-02` | 2026-12-15 | Tue | `PHY` | `TCH-03` (Arvind) | `TCH-04` (Sneha) | `TCH-05` (Daniel) | `TCH-01` (Rajesh) | `TCH-02` (Meera) |
| `EXM-03` | 2026-12-16 | Wed | `CHEM` | `TCH-04` (Sneha) | `TCH-05` (Daniel) | `TCH-01` (Rajesh) | `TCH-02` (Meera) | `TCH-03` (Arvind) |
| `EXM-04` | 2026-12-17 | Thu | `CS` | `TCH-05` (Daniel) | `TCH-01` (Rajesh) | `TCH-02` (Meera) | `TCH-03` (Arvind) | `TCH-04` (Sneha) |
| `EXM-05` | 2026-12-18 | Fri | `ENG` | `TCH-01` (Rajesh) | `TCH-02` (Meera) | `TCH-03` (Arvind) | `TCH-04` (Sneha) | `TCH-05` (Daniel) |
| `EXM-06` | 2026-12-19 | Sat | `ECON` | `TCH-02` (Meera) | `TCH-03` (Arvind) | `TCH-04` (Sneha) | `TCH-05` (Daniel) | `TCH-01` (Rajesh) |

---

## 8. Previous Exam Mock Data: Mid-Term Exam (`EXM-MT-2026`, Oct 2026)

* **Grading Scale:** `A+` (90–100%), `A` (80–89%), `B` (70–79%), `C` (60–69%), `D` (40–59%), `F` (< 40% in any subject or overall). `AB` = Absent (scored as 0, triggers `Compartment` / `Fail`).

### 10th Standard — Class `10A`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-10A-01` | Aarav Sharma | 92 | 88 | 85 | 94 | 86 | 89 | 534 | 89.0% | A | Pass |
| `STU-10A-02` | Diya Nair | 96 | 93 | 91 | 95 | 92 | 90 | 557 | 92.8% | A+ | Pass |
| `STU-10A-03` | Rohan Patel | 74 | 70 | 68 | 78 | 72 | 75 | 437 | 72.8% | B | Pass |
| `STU-10A-04` | Kavya Iyer | 85 | 82 | 84 | 88 | 90 | 86 | 515 | 85.8% | A | Pass |
| `STU-10A-05` | Devansh Singh | 52 | 48 | 55 | 62 | 58 | 54 | 329 | 54.8% | D | Pass |
| `STU-10A-06` | Priya Menon | 91 | 89 | 93 | 90 | 88 | 92 | 543 | 90.5% | A+ | Pass |
| `STU-10A-07` | Karthik Subramanian | 78 | 81 | 76 | 85 | 74 | 79 | 473 | 78.8% | B | Pass |
| `STU-10A-08` | Shruti Hegde | 88 | 84 | 87 | 86 | 91 | 85 | 521 | 86.8% | A | Pass |
| `STU-10A-09` | Nikhil Bansal | 32 | 36 | 44 | 50 | 48 | 42 | 252 | 42.0% | F | Fail (2 Sub) |
| `STU-10A-10` | Sneha Thomas | 82 | 79 | 81 | 84 | 89 | 83 | 498 | 83.0% | A | Pass |

### 10th Standard — Class `10B`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-10B-01` | Ishaan Verma | 84 | 86 | 80 | 89 | 82 | 81 | 502 | 83.7% | A | Pass |
| `STU-10B-02` | Ananya Rao | 94 | 91 | 92 | 93 | 95 | 91 | 556 | 92.7% | A+ | Pass |
| `STU-10B-03` | Vivaan Gupta | 68 | 72 | 65 | 74 | 70 | 69 | 418 | 69.7% | C | Pass |
| `STU-10B-04` | Saanvi Reddy | 89 | 85 | 88 | 90 | 87 | 86 | 525 | 87.5% | A | Pass |
| `STU-10B-05` | Arjun Mehta | 76 | 74 | 71 | 80 | 73 | 75 | 449 | 74.8% | B | Pass |
| `STU-10B-06` | Riya Chawla | 81 | 78 | 82 | 84 | 86 | 80 | 491 | 81.8% | A | Pass |
| `STU-10B-07` | Pranav Kulkarni | 64 | 61 | 59 | 70 | 65 | 62 | 381 | 63.5% | C | Pass |
| `STU-10B-08` | Aditi Deshpande | 90 | 88 | 91 | 89 | 93 | 90 | 541 | 90.2% | A+ | Pass |
| `STU-10B-09` | Harshvardhan Jain | 58 | 55 | 60 | 64 | 59 | 61 | 357 | 59.5% | D | Pass |
| `STU-10B-10` | Rhea Mathew | 86 | 83 | 85 | 87 | 90 | 84 | 515 | 85.8% | A | Pass |

### 10th Standard — Class `10C`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-10C-01` | Kabir Malhotra | 79 | 75 | 73 | 82 | 77 | 78 | 464 | 77.3% | B | Pass |
| `STU-10C-02` | Meera Joshi | 91 | 89 | 90 | 92 | 94 | 88 | 544 | 90.7% | A+ | Pass |
| `STU-10C-03` | Aditya Pillai | 85 | 87 | 82 | 91 | 80 | 83 | 508 | 84.7% | A | Pass |
| `STU-10C-04` | Nisha Kapoor | 72 | 68 | 74 | 75 | 81 | 76 | 446 | 74.3% | B | Pass |
| `STU-10C-05` | Siddharth Das | 60 | 58 | 62 | 66 | 64 | 61 | 371 | 61.8% | C | Pass |
| `STU-10C-06` | Tanvi Bhatia | 88 | 84 | 86 | 85 | 89 | 87 | 519 | 86.5% | A | Pass |
| `STU-10C-07` | Varun Shetty | 45 | 38 | 46 | 54 | 52 | 49 | 284 | 47.3% | F | Compartment (PHY) |
| `STU-10C-08` | Pooja Nambiar | 83 | 80 | 84 | 81 | 86 | 82 | 496 | 82.7% | A | Pass |
| `STU-10C-09` | Omkar Pawar | 71 | 73 | 69 | 76 | 70 | 72 | 431 | 71.8% | B | Pass |
| `STU-10C-10` | Maya George | 93 | 90 | 89 | 94 | 92 | 91 | 549 | 91.5% | A+ | Pass |

### 11th Standard — Class `11A`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-11A-01` | Reyansh Khanna | 88 | 85 | 82 | 91 | 84 | 86 | 516 | 86.0% | A | Pass |
| `STU-11A-02` | Aishwarya Nair | 95 | 92 | 94 | 96 | 91 | 93 | 561 | 93.5% | A+ | Pass |
| `STU-11A-03` | Manav Tiwari | 73 | 71 | 69 | 77 | 74 | 72 | 436 | 72.7% | B | Pass |
| `STU-11A-04` | Nandini Varma | 86 | 83 | 85 | 88 | 89 | 84 | 515 | 85.8% | A | Pass |
| `STU-11A-05` | Abhishek Dubey | 67 | 64 | 62 | 72 | 68 | 66 | 399 | 66.5% | C | Pass |
| `STU-11A-06` | Divya Sreenivas | 91 | 89 | 90 | 92 | 93 | 88 | 543 | 90.5% | A+ | Pass |
| `STU-11A-07` | Kunal Rawat | 77 | 79 | 75 | 83 | 76 | 78 | 468 | 78.0% | B | Pass |
| `STU-11A-08` | Lavanya Sundaram | 84 | 81 | 86 | 85 | 88 | 82 | 506 | 84.3% | A | Pass |
| `STU-11A-09` | Sahil Aggarwal | 62 | 59 | 61 | 68 | 64 | 63 | 377 | 62.8% | C | Pass |
| `STU-11A-10` | Hannah Joseph | 89 | 86 | 88 | 90 | 92 | 87 | 532 | 88.7% | A | Pass |

### 11th Standard — Class `11B`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-11B-01` | Dhruv Agarwal | 82 | 80 | 78 | 86 | 81 | 83 | 490 | 81.7% | A | Pass |
| `STU-11B-02` | Kritika Bose | 90 | 88 | 91 | 89 | 94 | 90 | 542 | 90.3% | A+ | Pass |
| `STU-11B-03` | Shaurya Saxena | 74 | 76 | 72 | 80 | 75 | 73 | 450 | 75.0% | B | Pass |
| `STU-11B-04` | Ishita Ghosh | 87 | 84 | 86 | 88 | 90 | 85 | 520 | 86.7% | A | Pass |
| `STU-11B-05` | Pranay Mishra | 61 | AB | 58 | 66 | 62 | 60 | 307 | 51.2% | F | Absent (PHY) |
| `STU-11B-06` | Swati Gokhale | 85 | 82 | 84 | 87 | 88 | 83 | 509 | 84.8% | A | Pass |
| `STU-11B-07` | Gaurav Thakur | 69 | 66 | 68 | 74 | 70 | 67 | 414 | 69.0% | C | Pass |
| `STU-11B-08` | Madhuri Kamath | 92 | 90 | 93 | 91 | 95 | 92 | 553 | 92.2% | A+ | Pass |
| `STU-11B-09` | Tejas Patwardhan | 78 | 81 | 77 | 84 | 76 | 79 | 475 | 79.2% | B | Pass |
| `STU-11B-10` | Grace Varghese | 83 | 79 | 81 | 85 | 89 | 84 | 501 | 83.5% | A | Pass |

### 11th Standard — Class `11C`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-11C-01` | Yashwant Sinha | 76 | 74 | 71 | 79 | 75 | 77 | 452 | 75.3% | B | Pass |
| `STU-11C-02` | Bhavna Choudhary | 88 | 85 | 87 | 89 | 91 | 86 | 526 | 87.7% | A | Pass |
| `STU-11C-03` | Ritvik Chatterjee | 81 | 83 | 79 | 87 | 80 | 82 | 492 | 82.0% | A | Pass |
| `STU-11C-04` | Simran Kaur | 91 | 89 | 90 | 93 | 92 | 89 | 544 | 90.7% | A+ | Pass |
| `STU-11C-05` | Tarun Bhardwaj | 54 | 51 | 56 | 62 | 58 | 55 | 336 | 56.0% | D | Pass |
| `STU-11C-06` | Pallavi Kulkarni | 84 | 80 | 83 | 86 | 87 | 82 | 502 | 83.7% | A | Pass |
| `STU-11C-07` | Akash Srivastava | 72 | 75 | 70 | 78 | 71 | 73 | 439 | 73.2% | B | Pass |
| `STU-11C-08` | Rekha Krishnan | 89 | 87 | 88 | 90 | 91 | 88 | 533 | 88.8% | A | Pass |
| `STU-11C-09` | Chirag Solanki | 65 | 62 | 64 | 70 | 66 | 68 | 395 | 65.8% | C | Pass |
| `STU-11C-10` | Claire D'Souza | 86 | 84 | 85 | 88 | 93 | 87 | 523 | 87.2% | A | Pass |

### 12th Standard — Class `12A`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-12A-01` | Vedant Joshi | 91 | 89 | 87 | 94 | 88 | 90 | 539 | 89.8% | A | Pass |
| `STU-12A-02` | Tara Menon | 98 | 96 | 95 | 97 | 96 | 96 | 578 | 96.3% | A+ | Pass (Topper) |
| `STU-12A-03` | Aryan Sengupta | 84 | 86 | 82 | 90 | 83 | 85 | 510 | 85.0% | A | Pass |
| `STU-12A-04` | Gayatri Bhatt | 90 | 88 | 92 | 89 | 93 | 91 | 543 | 90.5% | A+ | Pass |
| `STU-12A-05` | Harishankar Iyer | 79 | 81 | 77 | 85 | 78 | 80 | 480 | 80.0% | A | Pass |
| `STU-12A-06` | Roshni Pillai | 87 | 85 | 88 | 86 | 91 | 87 | 524 | 87.3% | A | Pass |
| `STU-12A-07` | Prateek Mahajan | 73 | 70 | 72 | 78 | 74 | 75 | 442 | 73.7% | B | Pass |
| `STU-12A-08` | Malavika Menon | 94 | 92 | 93 | 95 | 94 | 91 | 559 | 93.2% | A+ | Pass |
| `STU-12A-09` | Suryansh Pandey | 68 | 66 | 65 | 74 | 69 | 70 | 412 | 68.7% | C | Pass |
| `STU-12A-10` | Elena Kurian | 88 | 84 | 86 | 89 | 92 | 88 | 527 | 87.8% | A | Pass |

### 12th Standard — Class `12B`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-12B-01` | Samarjeet Gill | 80 | 78 | 76 | 84 | 79 | 81 | 478 | 79.7% | B | Pass |
| `STU-12B-02` | Zoya Siddiqui | 92 | 90 | 91 | 93 | 95 | 90 | 551 | 91.8% | A+ | Pass |
| `STU-12B-03` | Farhan Qureshi | 75 | 77 | 73 | 81 | 76 | 74 | 456 | 76.0% | B | Pass |
| `STU-12B-04` | Sana Mirza | 86 | 83 | 85 | 88 | 90 | 84 | 516 | 86.0% | A | Pass |
| `STU-12B-05` | Imran Sheikh | 62 | 59 | 61 | 68 | 64 | 63 | 377 | 62.8% | C | Pass |
| `STU-12B-06` | Fatima Khan | 89 | 87 | 90 | 88 | 92 | 88 | 534 | 89.0% | A | Pass |
| `STU-12B-07` | Danish Ali | 35 | 44 | 42 | 52 | 50 | 48 | 271 | 45.2% | F | Compartment (MATH) |
| `STU-12B-08` | Ayesha Begum | 84 | 81 | 83 | 86 | 88 | 82 | 504 | 84.0% | A | Pass |
| `STU-12B-09` | Bilal Ahmed | 71 | 73 | 69 | 76 | 72 | 74 | 435 | 72.5% | B | Pass |
| `STU-12B-10` | Sara Abraham | 91 | 88 | 89 | 92 | 94 | 90 | 544 | 90.7% | A+ | Pass |

### 12th Standard — Class `12C`

| Student ID | Name | MATH | PHY | CHEM | CS | ENG | ECON | Total (/600) | % | Grade | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| `STU-12C-01` | Raghavendra Rao | 85 | 83 | 81 | 88 | 82 | 84 | 503 | 83.8% | A | Pass |
| `STU-12C-02` | Anjali Nair | 93 | 91 | 92 | 94 | 95 | 90 | 555 | 92.5% | A+ | Pass |
| `STU-12C-03` | Vikramaditya Sen | 78 | 80 | 76 | 84 | 79 | 77 | 474 | 79.0% | B | Pass |
| `STU-12C-04` | Deepika Hegde | 87 | 85 | 88 | 86 | 89 | 85 | 520 | 86.7% | A | Pass |
| `STU-12C-05` | Naveen Kumar | 66 | 64 | 62 | 71 | 67 | 65 | 395 | 65.8% | C | Pass |
| `STU-12C-06` | Shreya Banerjee | 90 | 88 | 91 | 92 | 94 | 89 | 544 | 90.7% | A+ | Pass |
| `STU-12C-07` | Vishal Deshmukh | 74 | 72 | 70 | 79 | 73 | 75 | 443 | 73.8% | B | Pass |
| `STU-12C-08` | Vidya Balan | 88 | 86 | 87 | 89 | 91 | 86 | 527 | 87.8% | A | Pass |
| `STU-12C-09` | Ashwin Raj | 79 | 82 | 78 | 86 | 77 | 80 | 482 | 80.3% | A | Pass |
| `STU-12C-10` | Rachel Philip | 92 | 89 | 90 | 93 | 94 | 91 | 549 | 91.5% | A+ | Pass |

---

## 9. QA Test Cases & Assertions

1. **Teacher Double-Booking Guard (Timetable):** Attempt to assign `TCH-01` to `10B` on **Mon P1** (already in `10A`). Expected: `409 Conflict`.
2. **Multi-Subject Faculty Filter:** Query classes taught by `TCH-05`. Expected: returns both `ENG` and `ECON` slots without duplicating teacher load count.
3. **Attendance Threshold Trigger:** Run the weekly alert job on `10A`. Expected: flags `STU-10A-05` (60%) and `STU-10A-09` (20%), but excludes `STU-10A-04` (excused medical leave).
4. **Overdue Homework Escalation:** Run the daily homework check for **2026-12-06**. Expected: marks `STU-10A-09` on `HW-101` as `Overdue` and applies late penalty logic to `STU-10A-05`.
5. **Invigilation Double-Booking Check:** Attempt to assign `TCH-02` to `HALL-03` on **2026-12-14** (already assigned to `HALL-01`). Expected: `409 Conflict`.
6. **Absent (`AB`) vs. Zero (`0`) Handling:** Query `STU-11B-05` (Pranay Mishra) in `EXM-MT-2026`. Expected: `PHY` displays `AB` (not `0`), status is `Absent (PHY)`, and student is excluded from the `PHY` class average denominator.
7. **Compartment / Retest Queue:** Filter all 90 students where `Status != Pass`. Expected: returns exactly **4 students** (`STU-10A-09`, `STU-10C-07`, `STU-11B-05`, `STU-12B-07`).
8. **School & Standard Rank Calculation:** Run rank aggregation on `EXM-MT-2026`. Expected: School Topper = `STU-12A-02` (Tara Menon, 96.3%), 11th Topper = `STU-11A-02` (Aishwarya Nair, 93.5%), 10th Topper = `STU-10A-02` (Diya Nair, 92.8%).