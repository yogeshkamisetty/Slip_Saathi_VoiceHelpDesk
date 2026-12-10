-- Single Bank Architecture: Grameen Sahakari Bank with 2 Sub-Offices (Branch 1 & Branch 2)
-- Managed by: 1 Main Bank Manager (ADMIN), 2 Sub-Managers (1 per sub-office), 2 Bank Officers (1 per sub-office)

INSERT INTO banks (code, name, branch_name, city, ifsc_prefix, zone_code, account_length, active) VALUES
  ('GSB-0142', 'Grameen Sahakari Bank', 'Rampur Sub-Office (Main)', 'Rampur, AP', 'GSBK0000142', 'OFFICE_1', 12, TRUE),
  ('GSB-0143', 'Grameen Sahakari Bank', 'Tenali Sub-Office', 'Tenali, AP', 'GSBK0000143', 'OFFICE_2', 12, TRUE);

-- Seed 9 demo customer accounts inside Grameen Sahakari Bank (8 ACTIVE + 1 PENDING_VERIFICATION for KYC queue demo)
INSERT INTO bank_accounts (
  bank_code, account_number, mobile_number, holder_name, date_of_birth, address,
  kyc_id_type, kyc_id_last4, account_type, balance, daily_withdrawn, preferred_lang,
  status, kyc_status, verified_by, verified_at, created_at, version
) VALUES
  ('GSB-0142', '123456784521', '9848011223', 'SAVITRI DEVI', '1958-04-12', '14-2 GANDHI NAGAR, RAMPUR 522001', 'AADHAAR', '4812', 'SAVINGS', 85000.00, 0.00, 'te', 'ACTIVE', 'VERIFIED', 'manager.admin', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0142', '50123456789', '9848022334', 'LAKSHMI DEVI', '1962-08-19', '3-18 PANCHAYAT ROAD, RAMPUR 522001', 'AADHAAR', '7741', 'JAN_DHAN', 42500.00, 0.00, 'te', 'ACTIVE', 'VERIFIED', 'submgr.office1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0142', '123456781102', '9848033445', 'RAMESH KUMAR', '1975-01-25', '22-5 MAIN BAZAR, RAMPUR 522001', 'VOTER_ID', '9023', 'SAVINGS', 145000.00, 0.00, 'hi', 'ACTIVE', 'VERIFIED', 'submgr.office1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0142', '123456782204', '9848044556', 'P. VENKATAMMA', '1954-11-03', '9-12 TEMPLE STREET, RAMPUR 522001', 'AADHAAR', '3109', 'JAN_DHAN', 19800.00, 0.00, 'te', 'ACTIVE', 'VERIFIED', 'submgr.office1', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0143', '123456783306', '9848055667', 'M. SRINIVAS RAO', '1980-06-14', '8-45 RING ROAD, TENALI 522201', 'PAN', '5510', 'SAVINGS', 285000.00, 0.00, 'en', 'ACTIVE', 'VERIFIED', 'manager.admin', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0143', '123456784408', '9848066778', 'SITA MAHALAKSHMI', '1968-03-08', '4-71 MARKET STREET, TENALI 522201', 'AADHAAR', '6290', 'SAVINGS', 64000.00, 0.00, 'te', 'ACTIVE', 'VERIFIED', 'submgr.office2', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0143', '123456785510', '9848077889', 'NAGESWARA RAO', '1971-09-21', '11-8 TRUNK ROAD, TENALI 522201', 'VOTER_ID', '1405', 'SAVINGS', 95000.00, 0.00, 'te', 'ACTIVE', 'VERIFIED', 'submgr.office2', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0143', '123456786612', '9848088990', 'ANJALI SHARMA', '1986-12-01', '6-14 CANAL COLONY, TENALI 522201', 'AADHAAR', '8834', 'SAVINGS', 12000.00, 0.00, 'hi', 'ACTIVE', 'VERIFIED', 'submgr.office2', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 0),
  ('GSB-0142', '123456789901', '9848099001', 'SUBBA RAO PATEL', '1966-07-17', '17-9 RYTHU COLONY, RAMPUR 522001', 'AADHAAR', '2098', 'JAN_DHAN', 5000.00, 0.00, 'te', 'PENDING_VERIFICATION', 'PENDING', NULL, NULL, CURRENT_TIMESTAMP, 0);
