import fs from 'node:fs';
import path from 'node:path';
import { getDbStats, saveBudgetState } from './db.mjs';

const RAW_DIR = process.argv[2];
if (!RAW_DIR) {
  console.error('Usage: node server/importChase.mjs <path-to-chase-csv-dir>');
  process.exit(1);
}

const ACCOUNT_DEFS = [
  {
    file: 'Chase3692.csv',
    last4: '3692',
    id: 'acc_checking_primary',
    name: 'Primary Checking',
    type: 'checking',
    includeInBudget: true,
  },
  {
    file: 'Chase8007.csv',
    last4: '8007',
    id: 'acc_checking_household',
    name: 'Household Checking',
    type: 'checking',
    includeInBudget: false,
  },
  {
    file: 'Chase9127.csv',
    last4: '9127',
    id: 'acc_savings_main',
    name: 'Main Savings',
    type: 'savings',
    includeInBudget: false,
  },
];

const LAST4_TO_ACCOUNT = new Map(ACCOUNT_DEFS.map((a) => [a.last4, a]));

const CATEGORY_GROUPS = [
  { id: 'grp_income', name: 'Income', sortOrder: 0, isIncomeGroup: true },
  { id: 'grp_giving', name: 'Giving', sortOrder: 1 },
  { id: 'grp_housing', name: 'Housing', sortOrder: 2 },
  { id: 'grp_transportation', name: 'Transportation', sortOrder: 3 },
  { id: 'grp_food', name: 'Food', sortOrder: 4 },
  { id: 'grp_personal', name: 'Personal', sortOrder: 5 },
  { id: 'grp_lifestyle', name: 'Lifestyle', sortOrder: 6 },
  { id: 'grp_misc', name: 'Miscellaneous', sortOrder: 7 },
  { id: 'grp_health', name: 'Health', sortOrder: 8 },
  { id: 'grp_savings', name: 'Savings', sortOrder: 9 },
  { id: 'grp_debt', name: 'Debt', sortOrder: 10 },
];

const CATEGORIES = [
  // Income (Frozen on top)
  { id: 'cat_payroll', groupId: 'grp_income', name: 'Payroll', sortOrder: 0 },
  { id: 'cat_other_income', groupId: 'grp_income', name: 'Other Income', sortOrder: 1 },

  // Giving
  { id: 'cat_church', groupId: 'grp_giving', name: 'Church', sortOrder: 0 },
  { id: 'cat_donations', groupId: 'grp_giving', name: 'Donations', sortOrder: 1 },

  // Housing
  { id: 'cat_mortgage', groupId: 'grp_housing', name: 'Mortgage', sortOrder: 0 },
  { id: 'cat_internet', groupId: 'grp_housing', name: 'Internet', sortOrder: 1 },
  { id: 'cat_electricity', groupId: 'grp_housing', name: 'Electricity', sortOrder: 2 },
  { id: 'cat_lee_utility', groupId: 'grp_housing', name: 'Lee Utility', sortOrder: 3 },
  { id: 'cat_cellphone', groupId: 'grp_housing', name: 'Cellphone', sortOrder: 4 },
  { id: 'cat_alarm', groupId: 'grp_housing', name: 'Alarm', sortOrder: 5 },
  { id: 'cat_pet_insurance', groupId: 'grp_housing', name: 'Pet Insurance', sortOrder: 6 },

  // Transportation
  { id: 'cat_gas', groupId: 'grp_transportation', name: 'Gas', sortOrder: 0 },
  { id: 'cat_maintenance', groupId: 'grp_transportation', name: 'Maintenance', sortOrder: 1 },
  { id: 'cat_leos_car', groupId: 'grp_transportation', name: "Leo's Car", sortOrder: 2 },
  { id: 'cat_car_insurance', groupId: 'grp_transportation', name: 'Car Insurance', sortOrder: 3 },

  // Food
  { id: 'cat_groceries', groupId: 'grp_food', name: 'Groceries', sortOrder: 0 },
  { id: 'cat_restaurants', groupId: 'grp_food', name: 'Restaurants', sortOrder: 1 },

  // Personal
  { id: 'cat_clothing', groupId: 'grp_personal', name: 'Clothing', sortOrder: 0 },
  { id: 'cat_phone', groupId: 'grp_personal', name: 'Phone', sortOrder: 1 },
  { id: 'cat_fun_money', groupId: 'grp_personal', name: 'Fun Money', sortOrder: 2 },
  { id: 'cat_hair_cosmetics', groupId: 'grp_personal', name: 'Hair/Cosmetics', sortOrder: 3 },
  { id: 'cat_subscriptions', groupId: 'grp_personal', name: 'Subscriptions', sortOrder: 4 },

  // Lifestyle
  { id: 'cat_entertainment', groupId: 'grp_lifestyle', name: 'Entertainment', sortOrder: 0 },

  // Miscellaneous
  { id: 'cat_misc', groupId: 'grp_misc', name: 'Miscellaneous', sortOrder: 0 },

  // Health
  { id: 'cat_medicine', groupId: 'grp_health', name: 'Medicine/Vitamins', sortOrder: 0 },
  { id: 'cat_doctor', groupId: 'grp_health', name: 'Doctor Visits', sortOrder: 1 },
  { id: 'cat_auto_insurance', groupId: 'grp_health', name: 'Auto Insurance', sortOrder: 2 },

  // Savings
  { id: 'cat_emergency_fund', groupId: 'grp_savings', name: 'Emergency Fund', sortOrder: 0 },

  // Debt
  { id: 'cat_student_loan', groupId: 'grp_debt', name: 'Student Loan', sortOrder: 0 },
  { id: 'cat_heloc', groupId: 'grp_debt', name: 'HELOC', sortOrder: 1 },
];

/** Minimal RFC-4180 CSV parser supporting quoted fields */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return rows;
}

function toIsoDate(mmddyyyy) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(mmddyyyy.trim());
  if (!m) return mmddyyyy.trim();
  return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

function toCents(amountStr) {
  const num = Number.parseFloat(String(amountStr).replace(/,/g, '').trim());
  if (Number.isNaN(num)) return 0;
  return Math.round(num * 100);
}

function titleCase(str) {
  return str
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Ny|Fl|Us|Atm|Bjs|Cvs|Ups|Usps|Hulu|Aaa|Fpl|Lcec)\b/gi, (m) => m.toUpperCase());
}

/**
 * Aggressively strips sensitive information from bank descriptions:
 * - Account numbers, card last-4 digits, routing/PPD/WEB/trace/transaction IDs
 * - Personal names on Zelle / Venmo / CashApp / PayPal / P2P
 * - Phone numbers, URLs, street addresses, store numbers, city/state suffixes
 */
function sanitizeDescription(rawDesc, type, amountCents) {
  const desc = rawDesc.replace(/\s+/g, ' ').trim();
  const upper = desc.toUpperCase();

  // 1. P2P / Zelle / Venmo / CashApp — strip all personal names & reference IDs
  if (upper.includes('ZELLE')) {
    return amountCents >= 0 ? 'Zelle Transfer (Received)' : 'Zelle Transfer (Sent)';
  }
  if (upper.includes('VENMO')) {
    return amountCents >= 0 ? 'Venmo Transfer (Received)' : 'Venmo Transfer (Sent)';
  }
  if (upper.includes('CASH APP') || upper.includes('SQC*')) {
    return amountCents >= 0 ? 'Cash App Transfer (Received)' : 'Cash App Transfer (Sent)';
  }
  if (upper.includes('PAYPAL')) {
    return amountCents >= 0 ? 'PayPal Transfer (Received)' : 'PayPal Purchase';
  }

  // 2. Payroll / Direct Deposit / Tax / Interest — strip employer IDs & account info
  if (upper.includes('PAYROLL') || upper.includes('DIRECT DEP') || upper.includes('SALARY')) {
    return 'Payroll Direct Deposit';
  }
  if (upper.includes('INTEREST PAYMENT')) {
    return 'Savings Interest';
  }
  if (upper.includes('IRS TREAS') || upper.includes('TAX REF')) {
    return 'Tax Refund';
  }

  // 3. External / Bank Transfers & Card Payments — strip account numbers & confirmation IDs
  if (upper.includes('ONLINE TRANSFER')) {
    return amountCents >= 0 ? 'Bank Transfer (In)' : 'Bank Transfer (Out)';
  }
  if (upper.includes('PAYMENT TO CHASE CARD') || upper.includes('CHASE CREDIT CRD')) {
    return 'Credit Card Payment';
  }
  if (upper.includes('AMEX') || upper.includes('AMERICAN EXPRESS')) {
    return 'Amex Payment';
  }
  if (upper.includes('CAPITAL ONE') || upper.includes('DISCOVER') || upper.includes('CITI CARD')) {
    return 'Credit Card Payment';
  }
  if (upper.includes('ATM WITHDRAWAL') || upper.includes('NON-CHASE ATM')) {
    return 'ATM Cash Withdrawal';
  }
  if (upper.includes('ATM DEPOSIT') || upper.includes('MOBILE DEPOSIT') || upper.includes('REMOTE ONLINE DEPOSIT')) {
    return 'Check / Mobile Deposit';
  }
  if (upper.includes('CHECK ') && type === 'CHECK_PAID') {
    return 'Check Payment';
  }

  // 3.5 Match well-known merchants BEFORE aggressive regex stripping (avoids mangling ".com/bill" or "Bentonville AR")
  if (upper.includes('APPLE.COM/BILL') || upper.includes('APPLE.COM')) return 'Apple Services';
  if (upper.includes('ARVEST') && upper.includes('MORT')) return 'Arvest Mortgage';
  if (upper.includes('WAYFAIR')) return 'Wayfair Financing';
  if (upper.includes('MAZDA FINANCIAL')) return 'Mazda Financial';
  if (upper.includes('THIRD FEDERAL')) return 'Third Federal Savings';
  if (upper.includes('SUNPASS')) return 'SunPass Tolls';
  if (upper.includes('PAYZEN')) return 'PayZen Payment';
  if (upper.includes('ONLINE REALTIME TO TRUIST')) return 'External Transfer';
  if (upper.includes('PUBLIX')) return 'Publix';
  if (upper.includes('BJS FUEL') || upper.includes("BJ'S FUEL")) return "BJ's Fuel";
  if (upper.includes('BJS WHOLESALE') || upper.includes("BJ'S WHOLESALE")) return "BJ's Wholesale";
  if (upper.includes('SAMS CLUB') || upper.includes('SAMSCLUB') || upper.includes("SAM'S CLUB") || upper.includes('SAMS BENTONVILLE')) {
    return "Sam's Club";
  }
  if (upper.includes('WALMART') || upper.includes('WAL-MART') || upper.includes('WM SUPERCENTER')) return 'Walmart';
  if (upper.includes('TARGET')) return 'Target';
  if (upper.includes('ALDI')) return 'Aldi';
  if (upper.includes('KEY FOOD')) return 'Key Food';
  if (upper.includes('TRADER JOE')) return "Trader Joe's";
  if (upper.includes('COSTCO')) return 'Costco';
  if (upper.includes('WAWA')) return 'Wawa';
  if (upper.includes('AMAZON') || upper.includes('AMZN')) return 'Amazon';
  if (upper.includes('HOMEGOODS')) return 'HomeGoods';
  if (upper.includes('HOBBYLOBBY') || upper.includes('HOBBY LOBBY')) return 'Hobby Lobby';
  if (upper.includes('MARSHALLS')) return 'Marshalls';
  if (upper.includes('HOME DEPOT')) return 'The Home Depot';
  if (upper.includes('LOWES') || upper.includes("LOWE'S")) return "Lowe's";
  if (upper.includes('AFTERPAY')) return 'Afterpay';
  if (upper.includes('KLARNA')) return 'Klarna';
  if (upper.includes('AFFIRM')) return 'Affirm';
  if (upper.includes('OLD NAVY')) return 'Old Navy';
  if (upper.includes('STARBUCKS')) return 'Starbucks';
  if (upper.includes('DUNKIN')) return "Dunkin'";
  if (upper.includes('CHICK-FIL-A') || upper.includes('CHICK FIL A')) return 'Chick-fil-A';
  if (upper.includes('MCDONALD')) return "McDonald's";
  if (upper.includes('CHIPOTLE')) return 'Chipotle';
  if (upper.includes('TACO BELL')) return 'Taco Bell';
  if (upper.includes('KFC')) return 'KFC';
  if (upper.includes('OLIVE GARDEN')) return 'Olive Garden';
  if (upper.includes('APPLEBEE')) return "Applebee's";
  if (upper.includes('TROPICAL SMOOTHIE')) return 'Tropical Smoothie Cafe';
  if (upper.includes('COLD STONE')) return 'Cold Stone Creamery';
  if (upper.includes('CARVEL')) return 'Carvel';
  if (upper.includes('DOORDASH')) return 'DoorDash';
  if (upper.includes('UBER EATS')) return 'Uber Eats';
  if (upper.includes('UBER')) return 'Uber';
  if (upper.includes('NETFLIX')) return 'Netflix';
  if (upper.includes('SPOTIFY')) return 'Spotify';
  if (upper.includes('OPENAI') || upper.includes('CHATGPT')) return 'OpenAI';
  if (upper.includes('GOOGLE')) return 'Google Services';
  if (upper.includes('VERIZON')) return 'Verizon';
  if (upper.includes('T-MOBILE') || upper.includes('TMOBILE')) return 'T-Mobile';
  if (upper.includes('AT&T') || upper.includes('ATT ')) return 'AT&T';
  if (upper.includes('QUANTUM FIBER')) return 'Quantum Fiber';
  if (upper.includes('COMCAST') || upper.includes('XFINITY')) return 'Xfinity';
  if (upper.includes('VIVINT')) return 'Vivint Home Security';
  if (upper.includes('LEE CO UTILITIES') || upper.includes('LEE COUNTY UTILITIES')) return 'Lee County Utilities';
  if (upper.includes('FGUA')) return 'FGUA Water Utility';
  if (upper.includes('FPL') || upper.includes('LCEC')) return 'Electric Utility';
  if (upper.includes('TRUPANION')) return 'Trupanion Pet Insurance';
  if (upper.includes('GEICO') || upper.includes('PROGRESSIVE') || upper.includes('STATE FARM')) {
    return 'Auto Insurance';
  }
  if (upper.includes('OCEAN CHURCH') || upper.includes('OCEANCHURCH')) return 'Ocean Church';
  if (upper.includes('JETBLUE')) return 'JetBlue';
  if (upper.includes('AMTRAK')) return 'Amtrak';
  if (upper.includes('USPS')) return 'USPS';
  if (upper.includes('CVS')) return 'CVS Pharmacy';
  if (upper.includes('WALGREENS')) return 'Walgreens';
  if (upper.includes('TONY') && upper.includes('PIZZA')) return "Tony's NY Pizza";
  if (upper.includes('RED ROBIN')) return 'Red Robin';

  // 4. General merchant scrubbing
  let clean = desc
    // Remove leading bank prefixes
    .replace(/^(POS DEBIT|RECURRING CARD PURCHASE|CARD PURCHASE|DEBIT CARD PURCHASE|ORIG CO NAME:|ACH DEBIT|WEB PMTS)\s+/i, '')
    .replace(/^(SQ \*|TST\*|DD \*|SP \*|PAYPAL \*|IC\*|LS \*|PP\*)/i, '')
    // Remove IDs, trace numbers, PPD/WEB IDs, confirmation numbers
    .replace(/\b(PPD|WEB|CCD|TEL|CTX)\s*ID:\s*\S+/gi, '')
    .replace(/\b(TRANSACTION|TRANS|CONF|REF|TRACE|AUTH|ORDER|ACCT|CARD)\s*#?:?\s*[A-Z0-9-]+/gi, '')
    .replace(/\b(ACHPAYMENT|WEBPAYMENT|BILLPAY)\b/gi, '')
    .replace(/\.\.\.\d{4}\b/g, '')
    // Remove phone numbers & URLs
    .replace(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g, '')
    .replace(/\b(?:WWW\.)?[A-Z0-9-]+\.(COM|NET|ORG|IO|CO)\b/gi, '')
    // Remove trailing MM/DD date and ANY token containing 4+ digits (account/card/trace/hash safety net)
    .replace(/\s+\d{2}\/\d{2}\s*$/g, '')
    .replace(/\S*\d{4,}\S*/gi, '')
    // Remove store numbers like #13, #8130, T-2370, NO 646
    .replace(/\b(NO\.?\s*\d+|#\s*\d*|T-\d+)\b/gi, '')
    // Remove city/state tails
    .replace(
      /\b(NORTH FORT MYERS|N FT MYERS|N\.? FORT MYERS|FORT MYERS|FT\.? MYERS|CAPE CORAL|PUNTA GORDA|ESTERO|BONITA SPRINGS|NAPLES|LEHIGH ACRES|KISSIMMEE|ORLANDO|MIAMI|TAMPA|SARASOTA|BABCOCK RANCH|BENTONVILLE|WASHINGTON DC|SAN FRANCISCO|NEW YORK|CUPERTINO|SEATTLE|MENLO PARK)\b.*$/i,
      ''
    )
    .replace(/\b(FL|CA|NY|TX|WA|DE|NJ|GA|NC|VA|MA|IL|AZ|OH|PA|UT|CO|NV|TN|MN|AR|DC)\s*$/i, '')
    // Remove leftover punctuation/multiple spaces
    .replace(/[*_#]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[-,./:\s]+|[-,./:\s]+$/g, '')
    .trim();

  if (!clean || clean.length <= 2) return 'Card Purchase';
  return titleCase(clean).slice(0, 48);
}

function categorizeTransaction(payee, amountCents) {
  const u = payee.toUpperCase();

  // Inflows go to Income group categories (which feed Ready to Assign)
  if (amountCents > 0) {
    if (/(PAYROLL|DIRECT DEPOSIT|SALARY)/.test(u)) return 'cat_payroll';
    return 'cat_other_income';
  }

  // Giving
  if (/(OCEAN CHURCH|CHURCH|TITHE)/.test(u)) return 'cat_church';
  if (/(DONATION|CHARITY|GOFUNDME)/.test(u)) return 'cat_donations';

  // Housing
  if (/(ARVEST MORTGAGE|MORTGAGE|RENT|HOA|PROPERTY)/.test(u)) return 'cat_mortgage';
  if (/(QUANTUM FIBER|XFINITY|COMCAST|INTERNET|FIBER|SPECTRUM)/.test(u)) return 'cat_internet';
  if (/(ELECTRIC|FPL|LCEC)/.test(u)) return 'cat_electricity';
  if (/(LEE COUNTY UTILITIES|FGUA|WATER UTILITY)/.test(u)) return 'cat_lee_utility';
  if (/(T-MOBILE|VERIZON|AT&T)/.test(u)) return 'cat_cellphone';
  if (/(VIVINT|ALARM|ADT|RING)/.test(u)) return 'cat_alarm';
  if (/(TRUPANION|PET INSURANCE)/.test(u)) return 'cat_pet_insurance';

  // Transportation
  if (/(WAWA|BJ'S FUEL|SHELL|CHEVRON|RACETRAC|EXXON|MOBIL|CIRCLE K|7-ELEVEN|GAS|FUEL|SUNPASS|TOLL)/.test(u)) {
    return 'cat_gas';
  }
  if (/(MAZDA FINANCIAL)/.test(u)) return 'cat_leos_car';
  if (/(GEICO|PROGRESSIVE|STATE FARM|CAR INSURANCE)/.test(u)) return 'cat_car_insurance';
  if (/(AUTOZONE|JIFFY LUBE|TIRE|OIL CHANGE|CAR WASH|MECHANIC|REPAIR)/.test(u)) return 'cat_maintenance';

  // Food
  if (/(PUBLIX|SAM'S CLUB|WALMART|ALDI|KEY FOOD|TRADER JOE|COSTCO|BJ'S WHOLESALE|GROCERY|MARKET|WHOLE FOODS|WINN-DIXIE|SPROUTS)/.test(u)) {
    return 'cat_groceries';
  }
  if (
    /(PIZZA|RED ROBIN|CHICK-FIL-A|MCDONALD|CHIPOTLE|DOORDASH|UBER EATS|GRUBHUB|TACO BELL|KFC|OLIVE GARDEN|APPLEBEE|TROPICAL SMOOTHIE|COLD STONE|CARVEL|STARBUCKS|DUNKIN|COFFEE|CAFE|BAKERY|DONUT|BURGER|SUSHI|GRILL|BISTRO|KITCHEN|DINER|RESTAURANT|WENDY|SUBWAY|PANERA|POPEYES|CULVER|OUTBACK|CHILI|WAFFLE|IHOP|PANDA|DOMINO|WINGSTOP|ZAXBY|FIVE GUYS|STEAK|DELI|BBQ|PUB)/.test(
      u
    )
  ) {
    return 'cat_restaurants';
  }

  // Personal
  if (/(OLD NAVY|MARSHALLS|ROSS|TJ MAXX|NIKE|BURLINGTON|KOHL|MACY|GAP|ZARA|H&M|SHEIN)/.test(u)) {
    return 'cat_clothing';
  }
  if (/(BARBER|SALON|SPA|NAIL|SEPHORA|ULTA|COSMETIC|HAIR)/.test(u)) return 'cat_hair_cosmetics';
  if (/(APPLE SERVICES|NETFLIX|SPOTIFY|OPENAI|GOOGLE SERVICES|HULU|DISNEY|YOUTUBE|ICLOUD|ADOBE|MICROSOFT|PRIME|PLAYSTATION|XBOX|NINTENDO|PATREON|SUBSTACK)/.test(u)) {
    return 'cat_subscriptions';
  }
  if (/(HOBBY LOBBY|HOMEGOODS|AMAZON|TARGET)/.test(u)) return 'cat_fun_money';

  // Lifestyle
  if (/(JETBLUE|AMTRAK|MARGARITAVILLE|MOVIE|CINEMA|AMC|REGAL|AIRLINE|HOTEL|AIRBNB|UNIVERSAL|TICKET|CONCERT|BOWLING|GOLF)/.test(u)) {
    return 'cat_entertainment';
  }

  // Health
  if (/(CVS|WALGREENS|PHARMACY|VITAMIN|WELLNESS)/.test(u)) return 'cat_medicine';
  if (/(DOCTOR|MEDICAL|DENTAL|CLINIC|HOSPITAL|THERAPY|OPTICAL|PAYZEN)/.test(u)) return 'cat_doctor';
  if (/(AUTO INSURANCE)/.test(u)) return 'cat_auto_insurance';

  // Debt
  if (/(THIRD FEDERAL|HELOC)/.test(u)) return 'cat_heloc';
  if (/(STUDENT LOAN|NAVIENT|NELNET|MOHELA|SOFI|WAYFAIR FINANCING|CREDIT CARD PAYMENT|AMEX PAYMENT)/.test(u)) {
    return 'cat_student_loan';
  }

  return 'cat_misc';
}

async function main() {
  const rawRecords = [];
  let seq = 1;

  for (const acc of ACCOUNT_DEFS) {
    const filePath = path.join(RAW_DIR, acc.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing CSV file: ${filePath}`);
    }
    const text = fs.readFileSync(filePath, 'utf8');
    const rows = parseCsv(text);
    const dataRows = rows.slice(1); // skip header

    for (const cols of dataRows) {
      const [, postingDate, description = '', amountStr = '0', type = '', balanceStr = ''] = cols;
      if (!postingDate || !amountStr) continue;
      const date = toIsoDate(postingDate);
      const amount = toCents(amountStr);
      const cleared = balanceStr && balanceStr.trim() !== '' ? 'cleared' : 'uncleared';

      // Extract internal transfer metadata BEFORE scrubbing sensitive numbers
      const xferMatch = /Online Transfer (to|from) (CHK|SAV) \.\.\.(\d{4}) transaction#:\s*(\d+)/i.exec(description);
      let internalXfer = null;
      if (xferMatch) {
        const otherAcc = LAST4_TO_ACCOUNT.get(xferMatch[3]);
        if (otherAcc && otherAcc.id !== acc.id) {
          internalXfer = {
            direction: xferMatch[1].toLowerCase(),
            otherAccountId: otherAcc.id,
            otherAccountName: otherAcc.name,
            txNumber: xferMatch[4],
          };
        }
      }

      const payee = sanitizeDescription(description, type, amount);
      rawRecords.push({
        id: `tx_chase_${String(seq++).padStart(4, '0')}`,
        accountId: acc.id,
        date,
        payee,
        amount,
        cleared,
        internalXfer,
      });
    }
  }

  // Pair internal transfers by Chase transaction number so both sides link cleanly
  const byTxNum = new Map();
  for (const r of rawRecords) {
    if (r.internalXfer) {
      const key = r.internalXfer.txNumber;
      if (!byTxNum.has(key)) byTxNum.set(key, []);
      byTxNum.get(key).push(r);
    }
  }

  const transactions = [];
  for (const r of rawRecords) {
    let transferAccountId;
    let transferTransactionId;
    let payee = r.payee;
    let categoryId = categorizeTransaction(payee, r.amount);

    if (r.internalXfer) {
      const pairList = byTxNum.get(r.internalXfer.txNumber) || [];
      const counterpart = pairList.find((other) => other.id !== r.id && other.accountId === r.internalXfer.otherAccountId);
      if (counterpart) {
        transferAccountId = counterpart.accountId;
        transferTransactionId = counterpart.id;
        payee = `Transfer : ${r.internalXfer.otherAccountName}`;
        categoryId = null;
      }
    }

    transactions.push({
      id: r.id,
      accountId: r.accountId,
      date: r.date,
      payee,
      categoryId,
      memo: '',
      amount: r.amount,
      cleared: r.cleared,
      ...(transferAccountId ? { transferAccountId, transferTransactionId } : {}),
    });
  }

  // Apply user's exact Planned amounts for latestMonth (2026-11)
  const latestMonth = transactions.reduce((max, t) => (t.date.slice(0, 7) > max ? t.date.slice(0, 7) : max), '2026-11');
  const assignments = {
    [latestMonth]: {
      // Transportation ($1,155.00 planned)
      cat_gas: 32000,
      cat_maintenance: 0,
      cat_leos_car: 70000,
      cat_car_insurance: 13500,
      // Food ($1,000.00 planned)
      cat_groceries: 100000,
      cat_restaurants: 0,
      // Personal ($0.00 planned)
      cat_clothing: 0,
      cat_phone: 0,
      cat_fun_money: 0,
      cat_hair_cosmetics: 0,
      cat_subscriptions: 0,
    },
  };

  const now = new Date().toISOString();
  const state = {
    schemaVersion: 1,
    budgetName: 'Santana Budget',
    accounts: ACCOUNT_DEFS.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      closed: false,
      includeInBudget: a.includeInBudget,
      createdAt: now,
    })),
    categoryGroups: CATEGORY_GROUPS,
    categories: CATEGORIES,
    assignments,
    transactions,
  };

  await saveBudgetState(state);

  const stats = await getDbStats();
  console.log('Supabase import complete:', stats);

  // Print sanitized account balances & sample payees for verification
  const balByAcc = {};
  for (const a of state.accounts) balByAcc[a.id] = 0;
  for (const t of transactions) balByAcc[t.accountId] += t.amount;
  console.log('Consolidated account balances (cents):', balByAcc);

  const pairedCount = transactions.filter((t) => t.transferTransactionId).length / 2;
  console.log(`Paired internal transfers: ${pairedCount} pairs (${pairedCount * 2} rows)`);

  // Verify zero sensitive patterns remain
  const sensitivePattern = /(3692|8007|9127|transaction#|PPD ID|WEB ID|Genesis|Santana|\d{3}-\d{3}-\d{4})/i;
  const leaks = transactions.filter((t) => sensitivePattern.test(t.payee) || sensitivePattern.test(t.memo));
  console.log(`Sensitive pattern leak check: ${leaks.length} matches`);
  if (leaks.length > 0) {
    console.log('Sample leaks:', leaks.slice(0, 5));
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
