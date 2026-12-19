import { AUDIT_GENESIS_HASH, computeAuditEntryHash, generateRandomHex, sha256Hex } from "./crypto";
import { dbClearAll, dbGet, dbPut, dbPutMany, onLocalDbReset } from "./localDb";
import type {
  BankAccountRecord,
  BankBranchRecord,
  FormDefinitionRecord,
  LedgerEntryRecord,
  StaffUserRecord,
} from "./types";

const SEED_VERSION = "slip-saathi-v1";

/**
 * Visible local-sandbox demo credentials displayed inside a collapsible panel on /admin.
 * Passwords are stored exclusively as salted SHA-256 hashes inside IndexedDB (`staffUsers`).
 */
export const DEMO_STAFF_CREDENTIALS = [
  { username: "manager.admin", password: "Admin@Smart2026", role: "ADMIN", zone: "ALL" },
  { username: "submgr.office1", password: "SubMgr1@2026", role: "SUB_MANAGER", zone: "OFFICE_1 (Rampur)" },
  { username: "submgr.office2", password: "SubMgr2@2026", role: "SUB_MANAGER", zone: "OFFICE_2 (Tenali)" },
  { username: "officer.counter1", password: "Officer1@2026", role: "OFFICER", zone: "OFFICE_1 (Rampur)" },
  { username: "officer.counter2", password: "Officer2@2026", role: "OFFICER", zone: "OFFICE_2 (Tenali)" },
] as const;

export const SEED_BRANCHES: BankBranchRecord[] = [
  {
    code: "GSB-0142",
    name: "Grameen Sahakari Bank",
    branchName: "Rampur Sub-Office (Main)",
    city: "Rampur, AP",
    ifscPrefix: "GSBK0000142",
    zoneCode: "OFFICE_1",
    accountLength: 12,
    active: true,
  },
  {
    code: "GSB-0143",
    name: "Grameen Sahakari Bank",
    branchName: "Tenali Sub-Office",
    city: "Tenali, AP",
    ifscPrefix: "GSBK0000143",
    zoneCode: "OFFICE_2",
    accountLength: 12,
    active: true,
  },
];

export const SEED_FORMS: FormDefinitionRecord[] = [
  // Tier 1 — DIRECT (Immediate voice filling, no prior bank approval)
  {
    code: "deposit",
    flowType: "deposit",
    tier: "DIRECT",
    titleEn: "Cash Deposit Slip",
    titleHi: "नकद जमा पर्ची",
    titleTe: "నగదు జమ స్లిప్",
    descriptionEn: "Put cash into your account. PAN / Form 60 reminder shown for ₹50,000 or more.",
    descriptionHi: "खाते में पैसे जमा करें। ₹50,000 या अधिक पर पैन/फॉर्म 60 सूचना मिलेगी।",
    descriptionTe: "మీ ఖాతాలో నగదు జమ చేయండి. ₹50,000 లేదా ఎక్కువ మొత్తానికి PAN సూచన వస్తుంది.",
    requiresOtpForLinked: false,
    panReminderThreshold: 50000,
    active: true,
  },
  {
    code: "withdraw",
    flowType: "withdraw",
    tier: "DIRECT",
    titleEn: "Cash Withdrawal (Up to ₹50,000)",
    titleHi: "नकद निकासी (₹50,000 तक)",
    titleTe: "నగదు ఉపసంహరణ (₹50,000 వరకు)",
    descriptionEn: "Direct self-limit withdrawal. OTP required for linked accounts (Local Demo SMS).",
    descriptionHi: "सीधी निकासी। जुड़े खातों के लिए डेमो OTP आवश्यक है।",
    descriptionTe: "నేరుగా డ్రా చేసుకోవచ్చు. లింక్ చేసిన ఖాతాలకు డెమో OTP అవసరం.",
    requiresOtpForLinked: true,
    maxDirectAmount: 50000,
    active: true,
  },
  {
    code: "help",
    flowType: "help",
    tier: "DIRECT",
    titleEn: "Counter Queue Token & Help",
    titleHi: "काउंटर टोकन और सहायता",
    titleTe: "కౌంటర్ టోకెన్ & సహాయం",
    descriptionEn: "Passbook print token, pension check, or general counter assistance.",
    descriptionHi: "पासबुक प्रिंट, पेंशन जाँच या सामान्य कर्मचारी सहायता।",
    descriptionTe: "పాస్‌బుక్ ప్రింట్, పెన్షన్ విచారణ లేదా సిబ్బంది సహాయం.",
    requiresOtpForLinked: false,
    active: true,
  },
  {
    code: "cheque_deposit",
    tier: "DIRECT",
    titleEn: "Cheque Deposit Slip (Draft)",
    titleHi: "चेक जमा पर्ची (ड्राफ्ट)",
    titleTe: "చెక్ జమ స్లిప్ (డ్రాఫ్ట్)",
    descriptionEn: "Prepare a draft cheque deposit slip token for the drop box or counter.",
    descriptionHi: "ड्रॉप बॉक्स या काउंटर के लिए चेक जमा पर्ची ड्राफ्ट तैयार करें।",
    descriptionTe: "డ్రాప్ బాక్స్ లేదా కౌంటర్ కోసం చెక్ జమ స్లిప్ డ్రాఫ్ట్ సిద్ధం చేయండి.",
    requiresOtpForLinked: false,
    active: true,
  },
  // Tier 2 — APPROVAL_REQUIRED (Request Bank Authority first -> Unlock -> Voice fill)
  {
    code: "withdraw_high",
    flowType: "withdraw",
    tier: "APPROVAL_REQUIRED",
    titleEn: "High-Value Withdrawal (> ₹50,000)",
    titleHi: "बड़ी निकासी (> ₹50,000)",
    titleTe: "పెద్ద మొత్తంలో ఉపసంహరణ (> ₹50,000)",
    descriptionEn: "Requires Manager / Sub-Manager approval before filling the withdrawal slip.",
    descriptionHi: "पर्ची भरने से पहले प्रबंधक / उप-प्रबंधक की अनुमति आवश्यक है।",
    descriptionTe: "స్లిప్ నింపే ముందు మేనేజర్ / సబ్-మేనేజర్ అనుమతి అవసరం.",
    requiresOtpForLinked: true,
    active: true,
  },
  {
    code: "fd",
    flowType: "fd",
    tier: "APPROVAL_REQUIRED",
    titleEn: "Fixed Deposit (FD) Booking",
    titleHi: "फिक्स्ड डिपॉजिट (FD) फॉर्म",
    titleTe: "ఫిక్స్‌డ్ డిపాజిట్ (FD) ఫారమ్",
    descriptionEn: "Request branch permission first, then voice-fill FD amount and period.",
    descriptionHi: "पहले शाखा से अनुमति लें, फिर FD राशि और अवधि बोलकर भरें।",
    descriptionTe: "ముందుగా శాఖ అనుమతి తీసుకోండి, తర్వాత FD మొత్తం మరియు కాలపరిమితి నింపండి.",
    requiresOtpForLinked: true,
    active: true,
  },
  {
    code: "address",
    flowType: "address",
    tier: "APPROVAL_REQUIRED",
    titleEn: "Address / KYC / Mobile Update",
    titleHi: "पता / KYC / मोबाइल अपडेट",
    titleTe: "చిరునామా / KYC / మొబైల్ మార్పు",
    descriptionEn: "Sensitive profile update. Requires authority permission before form unlock.",
    descriptionHi: "संवेदनशील प्रोफ़ाइल बदलाव। फॉर्म खोलने से पहले अनुमति ज़रूरी है।",
    descriptionTe: "సున్నితమైన వివరాల మార్పు. ఫారమ్ కోసం ముందు అనుమతి అవసరం.",
    requiresOtpForLinked: true,
    active: true,
  },
  {
    code: "new_account",
    tier: "APPROVAL_REQUIRED",
    titleEn: "New Account Opening (KYC)",
    titleHi: "नया बैंक खाता खोलें (KYC)",
    titleTe: "కొత్త బ్యాంకు ఖాతా (KYC)",
    descriptionEn: "Submit KYC application for Manager / Sub-Manager review and activation.",
    descriptionHi: "प्रबंधक समीक्षा और सक्रियण के लिए नया खाता आवेदन भेजें।",
    descriptionTe: "మేనేజర్ పరిశీలన మరియు యాక్టివేషన్ కోసం దరఖాస్తు పంపండి.",
    requiresOtpForLinked: false,
    active: true,
  },
  {
    code: "cheque_book",
    tier: "APPROVAL_REQUIRED",
    titleEn: "Cheque Book Request",
    titleHi: "चेक बुक अनुरोध",
    titleTe: "చెక్ బుక్ అభ్యర్థన",
    descriptionEn: "Request approval for issuing a new 10/20 leaf cheque book.",
    descriptionHi: "नई चेक बुक जारी कराने के लिए बैंक अनुमति लें।",
    descriptionTe: "కొత్త చెక్ బుక్ కోసం బ్యాంకు అనుమతి కోరండి.",
    requiresOtpForLinked: false,
    active: true,
  },
  {
    code: "nominee",
    tier: "APPROVAL_REQUIRED",
    titleEn: "Nominee Update Request",
    titleHi: "नॉमिनी अपडेट अनुरोध",
    titleTe: "నామినీ మార్పు అభ్యర్థన",
    descriptionEn: "Request branch approval to add or update account nominee details.",
    descriptionHi: "नॉमिनी विवरण जोड़ने या बदलने हेतु अनुमति का अनुरोध करें।",
    descriptionTe: "నామినీ వివరాలు చేర్చడానికి లేదా మార్చడానికి అనుమతి కోరండి.",
    requiresOtpForLinked: false,
    active: true,
  },
];

function buildSeedAccounts(nowIso: string): BankAccountRecord[] {
  return [
    {
      id: 1,
      bankCode: "GSB-0142",
      accountNumber: "123456784521",
      mobileNumber: "9848011223",
      holderName: "SAVITRI DEVI",
      dateOfBirth: "1958-04-12",
      address: "14-2 GANDHI NAGAR, RAMPUR 522001",
      kycIdType: "AADHAAR",
      kycIdLast4: "4812",
      accountType: "SAVINGS",
      balance: 85000,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "manager.admin",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 2,
      bankCode: "GSB-0142",
      accountNumber: "50123456789",
      mobileNumber: "9848022334",
      holderName: "LAKSHMI DEVI",
      dateOfBirth: "1962-08-19",
      address: "3-18 PANCHAYAT ROAD, RAMPUR 522001",
      kycIdType: "AADHAAR",
      kycIdLast4: "7741",
      accountType: "JAN_DHAN",
      balance: 42500,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office1",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 3,
      bankCode: "GSB-0142",
      accountNumber: "123456781102",
      mobileNumber: "9848033445",
      holderName: "RAMESH KUMAR",
      dateOfBirth: "1975-01-25",
      address: "22-5 MAIN BAZAR, RAMPUR 522001",
      kycIdType: "VOTER_ID",
      kycIdLast4: "9023",
      accountType: "SAVINGS",
      balance: 145000,
      dailyWithdrawn: 0,
      preferredLang: "hi",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office1",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 4,
      bankCode: "GSB-0142",
      accountNumber: "123456782204",
      mobileNumber: "9848044556",
      holderName: "P. VENKATAMMA",
      dateOfBirth: "1954-11-03",
      address: "9-12 TEMPLE STREET, RAMPUR 522001",
      kycIdType: "AADHAAR",
      kycIdLast4: "3109",
      accountType: "JAN_DHAN",
      balance: 19800,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office1",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 5,
      bankCode: "GSB-0143",
      accountNumber: "123456783306",
      mobileNumber: "9848055667",
      holderName: "M. SRINIVAS RAO",
      dateOfBirth: "1980-06-14",
      address: "8-45 RING ROAD, TENALI 522201",
      kycIdType: "PAN",
      kycIdLast4: "5510",
      accountType: "SAVINGS",
      balance: 285000,
      dailyWithdrawn: 0,
      preferredLang: "en",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "manager.admin",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 6,
      bankCode: "GSB-0143",
      accountNumber: "123456784408",
      mobileNumber: "9848066778",
      holderName: "SITA MAHALAKSHMI",
      dateOfBirth: "1968-03-08",
      address: "4-71 MARKET STREET, TENALI 522201",
      kycIdType: "AADHAAR",
      kycIdLast4: "6290",
      accountType: "SAVINGS",
      balance: 64000,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office2",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 7,
      bankCode: "GSB-0143",
      accountNumber: "123456785510",
      mobileNumber: "9848077889",
      holderName: "NAGESWARA RAO",
      dateOfBirth: "1971-09-21",
      address: "11-8 TRUNK ROAD, TENALI 522201",
      kycIdType: "VOTER_ID",
      kycIdLast4: "1405",
      accountType: "SAVINGS",
      balance: 95000,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office2",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 8,
      bankCode: "GSB-0143",
      accountNumber: "123456786612",
      mobileNumber: "9848088990",
      holderName: "ANJALI SHARMA",
      dateOfBirth: "1986-12-01",
      address: "6-14 CANAL COLONY, TENALI 522201",
      kycIdType: "AADHAAR",
      kycIdLast4: "8834",
      accountType: "SAVINGS",
      balance: 12000,
      dailyWithdrawn: 0,
      preferredLang: "hi",
      status: "ACTIVE",
      kycStatus: "VERIFIED",
      verifiedBy: "submgr.office2",
      verifiedAt: nowIso,
      createdAt: nowIso,
    },
    {
      id: 9,
      bankCode: "GSB-0142",
      accountNumber: "123456789901",
      mobileNumber: "9848099001",
      holderName: "SUBBA RAO PATEL",
      dateOfBirth: "1966-07-17",
      address: "17-9 RYTHU COLONY, RAMPUR 522001",
      kycIdType: "AADHAAR",
      kycIdLast4: "2098",
      accountType: "JAN_DHAN",
      balance: 5000,
      dailyWithdrawn: 0,
      preferredLang: "te",
      status: "PENDING_VERIFICATION",
      kycStatus: "PENDING",
      createdAt: nowIso,
    },
  ];
}

let seedPromise: Promise<void> | null = null;
let seededInSession = false;

onLocalDbReset(() => {
  seededInSession = false;
  seedPromise = null;
});

export async function ensureLocalSeeded(): Promise<void> {
  if (seededInSession) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const marker = await dbGet<{ key: string; value: string }>("meta", "seedVersion");
    if (marker?.value === SEED_VERSION) {
      seededInSession = true;
      return;
    }

    const nowIso = new Date().toISOString();
    const accounts = buildSeedAccounts(nowIso);

    const staffMeta: Array<{
      id: number;
      username: string;
      password: string;
      fullName: string;
      role: StaffUserRecord["role"];
      zoneCode: StaffUserRecord["zoneCode"];
    }> = [
      {
        id: 1,
        username: "manager.admin",
        password: DEMO_STAFF_CREDENTIALS[0].password,
        fullName: "Rajeshwar Rao (Main Bank Manager)",
        role: "ADMIN",
        zoneCode: "ALL",
      },
      {
        id: 2,
        username: "submgr.office1",
        password: DEMO_STAFF_CREDENTIALS[1].password,
        fullName: "Lakshmi Narayana (Sub-Manager — Rampur)",
        role: "SUB_MANAGER",
        zoneCode: "OFFICE_1",
      },
      {
        id: 3,
        username: "submgr.office2",
        password: DEMO_STAFF_CREDENTIALS[2].password,
        fullName: "Anitha Devi (Sub-Manager — Tenali)",
        role: "SUB_MANAGER",
        zoneCode: "OFFICE_2",
      },
      {
        id: 4,
        username: "officer.counter1",
        password: DEMO_STAFF_CREDENTIALS[3].password,
        fullName: "Suresh Babu (Bank Officer — Rampur)",
        role: "OFFICER",
        zoneCode: "OFFICE_1",
      },
      {
        id: 5,
        username: "officer.counter2",
        password: DEMO_STAFF_CREDENTIALS[4].password,
        fullName: "Padma Priya (Bank Officer — Tenali)",
        role: "OFFICER",
        zoneCode: "OFFICE_2",
      },
    ];

    const staffUsers: StaffUserRecord[] = [];
    for (const u of staffMeta) {
      const salt = generateRandomHex(16);
      const hash = await sha256Hex(salt, u.password);
      staffUsers.push({
        id: u.id,
        username: u.username,
        fullName: u.fullName,
        role: u.role,
        zoneCode: u.zoneCode,
        passwordSalt: salt,
        passwordHash: hash,
        active: true,
        failedAttempts: 0,
        createdAt: nowIso,
      });
    }

    // Balanced double-entry opening ledger pairs for all ACTIVE accounts
    const ledgerRows: LedgerEntryRecord[] = [];
    let ledgerId = 1;
    for (const acc of accounts) {
      if (acc.status === "ACTIVE" && acc.balance > 0) {
        const groupId = `OPEN-${acc.id}`;
        ledgerRows.push({
          id: ledgerId++,
          entryGroupId: groupId,
          accountId: acc.id,
          debitCredit: "CREDIT",
          contraAccount: "CUSTOMER_OPENING",
          entryType: "CREDIT",
          amount: acc.balance,
          balanceBefore: 0,
          balanceAfter: acc.balance,
          description: `Opening demo balance (${acc.holderName})`,
          performedBy: "SYSTEM_SEED",
          createdAt: nowIso,
        });
        ledgerRows.push({
          id: ledgerId++,
          entryGroupId: groupId,
          accountId: acc.id,
          debitCredit: "DEBIT",
          contraAccount: "CUSTOMER_OPENING",
          entryType: "OPENING_CONTRA",
          amount: acc.balance,
          balanceBefore: 0,
          balanceAfter: acc.balance,
          description: `Contra leg: opening demo equity (${acc.holderName})`,
          performedBy: "SYSTEM_SEED",
          createdAt: nowIso,
        });
      }
    }

    await dbPutMany("branches", SEED_BRANCHES);
    await dbPutMany("forms", SEED_FORMS);
    await dbPutMany("accounts", accounts);
    await dbPutMany("staffUsers", staffUsers);
    await dbPutMany("ledger", ledgerRows);
    const genesisAudit = {
      id: 1,
      actorUsername: "SYSTEM_SEED",
      actorRole: "SYSTEM",
      action: "LOCAL_DB_INITIALIZED",
      targetType: "DATABASE",
      targetId: SEED_VERSION,
      details: "Seeded 2 branches, 9 demo accounts, 5 staff users, 10 form definitions (Local Demo Mode).",
      prevHash: AUDIT_GENESIS_HASH,
      createdAt: nowIso,
    };
    const genesisHash = await computeAuditEntryHash(genesisAudit);
    await dbPut("auditLogs", {
      ...genesisAudit,
      entryHash: genesisHash,
    });
    await dbPut("meta", { key: "seedVersion", value: SEED_VERSION });
    seededInSession = true;
  })().finally(() => {
    seedPromise = null;
  });

  return seedPromise;
}

export async function resetLocalDemoData(): Promise<void> {
  await dbClearAll();
  seededInSession = false;
  seedPromise = null;
  await ensureLocalSeeded();
}
