-- ════════════════════════════════════════════════════════════════════════════
--  SURGICAL DATABASE — PostgreSQL schema (Phase 2: department-wide, server-based)
--  Mirrors the data model of the local prototype (SurgicalDB.html) 1:1 so that a
--  JSON backup from the prototype can be migrated directly.
--  Target: PostgreSQL ≥ 14 (Supabase compatible: auth.users + Row Level Security)
-- ════════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── Lookups (enum-like; kept as tables so admins can extend without migration) ──
CREATE TABLE subspecialty (code text PRIMARY KEY, label text NOT NULL, sort int);
INSERT INTO subspecialty VALUES
 ('GS','General Surgery',1),('UGI','Upper GI',2),('HPB','HPB',3),('BR','Breast',4),('VS','Vascular',5),('CR','Colorectal',6),('TR','Trauma',7);

CREATE TYPE sex_t       AS ENUM ('Male','Female');
CREATE TYPE asa_t       AS ENUM ('I','II','III','IV','V','VI');
CREATE TYPE urgency_t   AS ENUM ('Elective','Urgent','Emergency');
CREATE TYPE approach_t  AS ENUM ('Open','Laparoscopic','Robotic','Endoscopic','Hybrid','Other');
CREATE TYPE cd_grade_t  AS ENUM ('I','II','IIIa','IIIb','IVa','IVb','V');   -- enum order = severity order
CREATE TYPE surg_role_t AS ENUM ('Primary','Assistant','Observer');
CREATE TYPE app_role_t  AS ENUM ('Surgeon','Subspecialty Admin','Department Admin','Department Head','Researcher');
CREATE TYPE timing_t    AS ENUM ('Intraoperative','Postoperative ≤30 d','Postoperative >30 d');

-- ── Users / surgeons (RBAC) ──
CREATE TABLE app_user (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- = auth.users.id in Supabase
  surgeon_code  text UNIQUE NOT NULL,                         -- S-001 (pseudonymous code used in exports)
  full_name     text NOT NULL,
  unit          text REFERENCES subspecialty(code),
  role          app_role_t NOT NULL DEFAULT 'Surgeon',
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── Patients: DIRECT IDENTIFIERS ARE ISOLATED HERE ──
CREATE TABLE patient_identity (
  patient_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hn            text UNIQUE NOT NULL,
  full_name     text,
  birth_date    date,
  created_at    timestamptz NOT NULL DEFAULT now()
);
-- research-facing pseudonym (no identifiers)
CREATE TABLE patient (
  patient_id    uuid PRIMARY KEY REFERENCES patient_identity(patient_id) ON DELETE CASCADE,
  study_id      text UNIQUE NOT NULL,                         -- P-00001
  sex           sex_t
);

-- ── Operations: one row per operation ──
CREATE TABLE operation (
  operation_id        text PRIMARY KEY,                       -- OP-YYYY-NNNN
  patient_id          uuid NOT NULL REFERENCES patient(patient_id),
  subspecialty        text NOT NULL REFERENCES subspecialty(code),
  op_date             date NOT NULL,
  date_estimated      boolean NOT NULL DEFAULT false,
  age_years           smallint CHECK (age_years BETWEEN 0 AND 120),
  asa                 asa_t,
  bmi                 numeric(4,1) CHECK (bmi BETWEEN 10 AND 80),
  diagnosis           text NOT NULL,
  pathology           text,
  operation_name      text NOT NULL,
  urgency             urgency_t NOT NULL,
  approach            approach_t NOT NULL,                    -- intention-to-treat
  anesthesia          text,
  op_time_min         smallint CHECK (op_time_min BETWEEN 1 AND 1440),
  ebl_ml              integer CHECK (ebl_ml BETWEEN 0 AND 30000),
  transfusion         boolean,
  intraop_complication text,
  conversion          boolean,
  drain               boolean,
  reoperation         boolean NOT NULL DEFAULT false,
  discharge_date      date CHECK (discharge_date IS NULL OR discharge_date >= op_date),
  los_days            integer GENERATED ALWAYS AS (discharge_date - op_date) STORED,
  readmission_30d     boolean NOT NULL DEFAULT false,
  mortality_30d       boolean NOT NULL DEFAULT false,
  icu_admission       boolean,
  followup_complete   boolean NOT NULL DEFAULT false,
  specialty_data      jsonb NOT NULL DEFAULT '{}'::jsonb,     -- subspecialty-specific variables (configurable)
  notes               text,
  lesson_learned      text,
  created_by          uuid REFERENCES app_user(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_by          uuid REFERENCES app_user(id),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON operation (op_date);
CREATE INDEX ON operation (subspecialty, op_date);
CREATE INDEX ON operation (patient_id);
CREATE INDEX ON operation USING gin (specialty_data);

-- many surgeons per operation
CREATE TABLE operation_surgeon (
  operation_id  text REFERENCES operation(operation_id) ON DELETE CASCADE,
  user_id       uuid REFERENCES app_user(id),
  role          surg_role_t NOT NULL,
  PRIMARY KEY (operation_id, user_id)
);

-- ── Complications: one row per event ──
CREATE TABLE complication (
  complication_id  text PRIMARY KEY,                          -- CX-NNNNN
  operation_id     text NOT NULL REFERENCES operation(operation_id) ON DELETE CASCADE,
  event_date       date,
  category         text NOT NULL,
  detail           text,
  cd_grade         cd_grade_t NOT NULL,
  treatment        text,
  timing           timing_t NOT NULL DEFAULT 'Postoperative ≤30 d',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON complication (operation_id);

-- ── Follow-up visits (multiple per operation) ──
CREATE TABLE followup (
  followup_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id  text NOT NULL REFERENCES operation(operation_id) ON DELETE CASCADE,
  visit_date    date NOT NULL,
  status        text,
  notes         text
);

-- ── Procedure catalog (auto-mapping + training targets) ──
CREATE TABLE procedure_catalog (
  id          text PRIMARY KEY,
  grp         text NOT NULL,
  name        text NOT NULL,
  target_solo smallint,
  match_regex text,             -- case-insensitive regex on operation_name
  unit_only   text REFERENCES subspecialty(code)
);

-- ── Personal competency log ──
CREATE TABLE reflection (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES app_user(id),
  operation_id  text REFERENCES operation(operation_id) ON DELETE SET NULL,
  ref_date      date, operation_text text, went_well text, to_improve text, lesson text, supervisor_feedback text,
  category      text, needs_followup boolean DEFAULT false
);
CREATE TABLE self_score (user_id uuid REFERENCES app_user(id), ym char(7), score numeric(2,1) CHECK (score BETWEEN 1 AND 5), note text, PRIMARY KEY (user_id, ym));

-- ── Audit log (append-only) ──
CREATE TABLE audit_log (
  id          bigserial PRIMARY KEY,
  ts          timestamptz NOT NULL DEFAULT now(),
  user_id     uuid,
  action      text NOT NULL,              -- CREATE / UPDATE / DELETE / EXPORT / IMPORT
  entity      text NOT NULL,
  entity_id   text,
  before_data jsonb,
  after_data  jsonb
);
CREATE OR REPLACE FUNCTION fn_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log(user_id, action, entity, entity_id, before_data, after_data)
  VALUES (nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
          TG_OP, TG_TABLE_NAME,
          COALESCE(to_jsonb(NEW)->>(TG_ARGV[0]), to_jsonb(OLD)->>(TG_ARGV[0])),
          CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER trg_audit_op AFTER INSERT OR UPDATE OR DELETE ON operation    FOR EACH ROW EXECUTE FUNCTION fn_audit('operation_id');
CREATE TRIGGER trg_audit_cx AFTER INSERT OR UPDATE OR DELETE ON complication FOR EACH ROW EXECUTE FUNCTION fn_audit('complication_id');
REVOKE UPDATE, DELETE ON audit_log FROM PUBLIC;

-- ── Derived operation-level outcomes (highest Clavien-Dindo per operation) ──
CREATE VIEW v_operation_outcome AS
SELECT o.*,
       p.study_id,
       count(c.complication_id)                    AS n_complications,
       (count(c.complication_id) > 0)              AS any_complication,
       max(c.cd_grade)                             AS max_cd_grade,      -- enum order = severity
       COALESCE(max(c.cd_grade) >= 'IIIa', false)  AS major_complication,
       (o.mortality_30d OR COALESCE(max(c.cd_grade) = 'V', false)) AS death_30d
FROM operation o
JOIN patient p USING (patient_id)
LEFT JOIN complication c USING (operation_id)
GROUP BY o.operation_id, p.study_id;

-- ── De-identified research view (what the Researcher role can read) ──
CREATE VIEW v_research_operations AS
SELECT operation_id, study_id AS patient_id, subspecialty, op_date, age_years, asa, bmi, diagnosis, pathology,
       operation_name, urgency, approach, op_time_min, ebl_ml, transfusion, conversion, drain,
       any_complication, n_complications, max_cd_grade, major_complication, reoperation, los_days,
       readmission_30d, death_30d, icu_admission, followup_complete, specialty_data
FROM v_operation_outcome;           -- no HN / name: patient_identity is never joined

-- ── Row Level Security (Supabase) — sketch ──
ALTER TABLE operation        ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION my_role() RETURNS app_role_t LANGUAGE sql STABLE AS $$ SELECT role FROM app_user WHERE id = auth.uid() $$;
CREATE OR REPLACE FUNCTION my_unit() RETURNS text       LANGUAGE sql STABLE AS $$ SELECT unit FROM app_user WHERE id = auth.uid() $$;

CREATE POLICY op_read ON operation FOR SELECT USING (
  my_role() IN ('Department Admin','Department Head')
  OR (my_role() = 'Subspecialty Admin' AND subspecialty = my_unit())
  OR EXISTS (SELECT 1 FROM operation_surgeon s WHERE s.operation_id = operation.operation_id AND s.user_id = auth.uid()));
CREATE POLICY op_write ON operation FOR ALL USING (
  my_role() = 'Department Admin'
  OR (my_role() = 'Subspecialty Admin' AND subspecialty = my_unit())
  OR (my_role() = 'Surgeon' AND EXISTS (SELECT 1 FROM operation_surgeon s WHERE s.operation_id = operation.operation_id AND s.user_id = auth.uid())));
CREATE POLICY pid_read ON patient_identity FOR SELECT USING (my_role() IN ('Surgeon','Subspecialty Admin','Department Admin'));
-- Researcher: GRANT SELECT ON v_research_operations, complication only.

-- ════════════════════════════════════════════════════════════════════════════
--  ONCOLOGY MODULE (Universal Surgical Oncology Database)
--  Missing-data taxonomy: NULL = missing · 'N/A' · 'Unknown' · 'Not recorded' stored as text values
-- ════════════════════════════════════════════════════════════════════════════
CREATE TYPE cancer_type_t AS ENUM ('Colorectal cancer','Gastric cancer','Esophageal cancer','Hepatocellular carcinoma','Cholangiocarcinoma',
  'Gallbladder cancer','Pancreatic cancer','Breast cancer','Thyroid cancer','Adrenal cancer','Soft tissue tumor','Other surgical malignancy');

-- patient-level survival status (shared by all operations of the patient)
CREATE TABLE patient_followup (
  patient_id    uuid PRIMARY KEY REFERENCES patient(patient_id) ON DELETE CASCADE,
  last_fu_date  date,
  vital_status  text CHECK (vital_status IN ('Alive','Dead','Unknown')),
  death_date    date,
  death_cause   text CHECK (death_cause IN ('Cancer-related','Treatment-related','Other cause','Unknown')),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (vital_status <> 'Dead' OR death_date IS NOT NULL OR death_cause = 'Unknown')
);

-- one row per cancer operation; frequently analysed fields are typed columns, the rest in jsonb
CREATE TABLE oncology_case (
  operation_id   text PRIMARY KEY REFERENCES operation(operation_id) ON DELETE CASCADE,
  cancer_type    cancer_type_t NOT NULL,
  episode        text NOT NULL DEFAULT 'Index (primary) operation',
  intent         text,
  r_status       text CHECK (r_status IN ('R0','R1','R2','RX','Unknown','Not recorded','N/A')),
  ln_total       smallint CHECK (ln_total >= 0),
  ln_pos         smallint CHECK (ln_pos >= 0),
  ln_ratio       numeric(5,3) GENERATED ALWAYS AS (CASE WHEN ln_total > 0 THEN ln_pos::numeric / ln_total END) STORED,
  ct text, cn text, cm text, pt text, pn text, pm text, ypt text, ypn text, ypm text,
  stage          text,
  tnm_edition    text,
  rec_status     text CHECK (rec_status IN ('No recurrence (confirmed at last follow-up)','Recurrence','Unknown','Not assessed')),
  second_primary text, second_primary_date date,
  universal_data jsonb NOT NULL DEFAULT '{}'::jsonb,   -- remaining modules 01–09 (see Data Dictionary)
  disease_data   jsonb NOT NULL DEFAULT '{}'::jsonb,   -- disease-specific variables
  CHECK (ln_pos IS NULL OR ln_total IS NULL OR ln_pos <= ln_total)
);

CREATE TABLE recurrence (
  recurrence_id  text PRIMARY KEY,
  operation_id   text NOT NULL REFERENCES oncology_case(operation_id) ON DELETE CASCADE,
  rec_date       date NOT NULL,
  pattern        text CHECK (pattern IN ('Local','Regional','Distant')),
  site           text, subsequent_treatment text, reoperation boolean
);

-- survival endpoints (time zero = index operation; definitions in Data Dictionary)
CREATE VIEW v_survival AS
WITH fr AS (SELECT operation_id, min(rec_date) AS first_rec FROM recurrence GROUP BY operation_id)
SELECT o.operation_id, p.study_id, oc.cancer_type, o.op_date,
       f.last_fu_date, f.vital_status, f.death_date, f.death_cause, fr.first_rec,
       -- OS
       CASE WHEN f.vital_status = 'Dead' THEN f.death_date - o.op_date ELSE f.last_fu_date - o.op_date END AS os_days,
       (f.vital_status = 'Dead')::int AS os_event,
       -- RFS (STEEP): eligible = curative, non-R2, recurrence status known
       CASE WHEN oc.intent = 'Curative' AND coalesce(oc.r_status,'') <> 'R2'
                 AND (oc.rec_status = 'No recurrence (confirmed at last follow-up)' OR (oc.rec_status = 'Recurrence' AND fr.first_rec IS NOT NULL))
            THEN coalesce(least(fr.first_rec, CASE WHEN f.vital_status='Dead' THEN f.death_date END), f.last_fu_date) - o.op_date END AS rfs_days,
       CASE WHEN oc.intent = 'Curative' AND coalesce(oc.r_status,'') <> 'R2'
                 AND (oc.rec_status = 'No recurrence (confirmed at last follow-up)' OR (oc.rec_status = 'Recurrence' AND fr.first_rec IS NOT NULL))
            THEN (fr.first_rec IS NOT NULL OR f.vital_status = 'Dead')::int END AS rfs_event,
       -- CSS
       CASE WHEN f.vital_status = 'Dead' THEN f.death_date - o.op_date ELSE f.last_fu_date - o.op_date END AS css_days,
       (f.vital_status = 'Dead' AND f.death_cause = 'Cancer-related')::int AS css_event,
       -- 90-day mortality (NULL = unknown)
       CASE WHEN f.vital_status = 'Dead' AND f.death_date - o.op_date <= 90 THEN 1
            WHEN coalesce(f.death_date, f.last_fu_date) - o.op_date >= 90 THEN 0 END AS mortality_90d
FROM oncology_case oc
JOIN operation o USING (operation_id)
JOIN patient p ON p.patient_id = o.patient_id
LEFT JOIN patient_followup f ON f.patient_id = o.patient_id
LEFT JOIN fr USING (operation_id)
WHERE oc.episode = 'Index (primary) operation';
