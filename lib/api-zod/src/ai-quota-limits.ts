export const AI_REQUEST_QUOTA_LIMITS = {
  global: {
    dailyLimit: 220,
    backupStop: 250,
  },
  categories: {
    supervisor: { dailyLimit: 3, backupStop: 4 },
    boss: { dailyLimit: 3, backupStop: 6 },
    ownerQuestion: { dailyLimit: 9, backupStop: 12 },
    ocr: { dailyLimit: 55, backupStop: 60 },
    voice: { dailyLimit: 22, backupStop: 25 },
  },
} as const;
