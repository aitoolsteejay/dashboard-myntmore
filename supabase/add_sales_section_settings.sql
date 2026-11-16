-- Admins can switch individual Sales & Outreach sections off (Settings -> Sales Sections): a switched-off
-- section disappears from the Sales entry page and the Dashboard's Sales & Outreach block. Its data is kept.
-- One row per section; a section with no row is ON. Run this BEFORE using the new Settings tab
-- (until then every section simply stays on and the switches show a notice). Safe to re-run.
CREATE TABLE IF NOT EXISTS myntmore.sales_section_settings (
  section_id text PRIMARY KEY,
  enabled    boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE myntmore.sales_section_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON myntmore.sales_section_settings TO authenticated;

-- Everyone on the team reads it (the Sales page and Dashboard need to know what is on); only admins change it.
DROP POLICY IF EXISTS sales_section_settings_internal_read ON myntmore.sales_section_settings;
CREATE POLICY sales_section_settings_internal_read ON myntmore.sales_section_settings
  FOR SELECT TO authenticated USING (myntmore.is_internal_user());

DROP POLICY IF EXISTS sales_section_settings_admin_all ON myntmore.sales_section_settings;
CREATE POLICY sales_section_settings_admin_all ON myntmore.sales_section_settings
  FOR ALL TO authenticated
  USING (myntmore.has_role(auth.uid(), 'admin'))
  WITH CHECK (myntmore.has_role(auth.uid(), 'admin'));
