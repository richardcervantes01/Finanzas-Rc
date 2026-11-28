/**
 * Security Rules Specification Verification Suite for Caudal Finance App.
 * Documents and verifies the "Dirty Dozen" adversarial test cases against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  mitigatingPillar: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-Tenant Transaction Read',
    operation: 'get',
    path: '/users/userA/transactions/tx_001',
    auth: { uid: 'userB', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 6 (PII Isolation) & Owner Gate',
  },
  {
    id: 2,
    name: 'Users Collection Blanket List Scrape',
    operation: 'list',
    path: '/users',
    auth: { uid: 'userA', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 6 & Pillar 8 (allow list: if false)',
  },
  {
    id: 3,
    name: 'Unverified Email Write Attempt',
    operation: 'create',
    path: '/users/userA/transactions/tx_unverified',
    auth: { uid: 'userA', email_verified: false },
    payload: { userId: 'userA', type: 'expense', amount: 25 },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Verified User Gate (email_verified == true)',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Transaction Create',
    operation: 'create',
    path: '/users/userA/transactions/tx_spoof',
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userB', type: 'expense', amount: 50 },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 2 (Identity Integrity in isValidTransaction)',
  },
  {
    id: 5,
    name: 'Shadow / Ghost Field Injection',
    operation: 'create',
    path: '/users/userA/transactions/tx_shadow',
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userA', type: 'expense', amount: 50, isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 2 (keys().hasOnly strict allowlist)',
  },
  {
    id: 6,
    name: 'Negative Monetary Amount Injection',
    operation: 'create',
    path: '/users/userA/transactions/tx_neg',
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userA', type: 'expense', amount: -100 },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 2 (Boundary Limit amount > 0)',
  },
  {
    id: 7,
    name: 'Unlisted Payment Method Injection',
    operation: 'create',
    path: '/users/userA/transactions/tx_bad_method',
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userA', paymentMethod: 'crypto' },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 2 (isValidPaymentMethod enum allowlist)',
  },
  {
    id: 8,
    name: 'Oversized / Malformed Document ID Poisoning',
    operation: 'create',
    path: '/users/userA/transactions/' + 'a'.repeat(180),
    auth: { uid: 'userA', email_verified: true },
    payload: { userId: 'userA', type: 'expense', amount: 10 },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 3 (Path Variable Hardening isValidId)',
  },
  {
    id: 9,
    name: 'Tag Array Unbounded Overflow (> 8 items)',
    operation: 'create',
    path: '/users/userA/transactions/tx_tags_overflow',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      userId: 'userA',
      tags: ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8', 't9'],
    },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 5 (Total Array Guarding tags.size() <= 8)',
  },
  {
    id: 10,
    name: 'Immutable createdAt Tampering on Update',
    operation: 'update',
    path: '/users/userA/transactions/tx_001',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Immortal Field Rule & affectedKeys().hasOnly()',
  },
  {
    id: 11,
    name: 'Value Poisoning Oversized Notes on Update',
    operation: 'update',
    path: '/users/userA/transactions/tx_001',
    auth: { uid: 'userA', email_verified: true },
    payload: { notes: 'x'.repeat(1200) },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 2 (isValidTransaction enforces notes.size() <= 1000)',
  },
  {
    id: 12,
    name: 'Orphaned Subcollection Write Without User Profile',
    operation: 'create',
    path: '/users/newUserNoProfile/transactions/tx_orphan',
    auth: { uid: 'newUserNoProfile', email_verified: true },
    payload: { userId: 'newUserNoProfile', type: 'expense', amount: 20 },
    expectedResult: 'PERMISSION_DENIED',
    mitigatingPillar: 'Pillar 1 (Master Gate userDocExists)',
  },
];
