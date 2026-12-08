-- CreateTable
CREATE TABLE "TechnologySystem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "managedInternally" BOOLEAN NOT NULL DEFAULT false,
    "partnerName" TEXT,
    "comment" TEXT,
    "status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "originType" TEXT NOT NULL DEFAULT 'HUMAN',
    "rationale" TEXT,
    "verifiedBy" TEXT,
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TechnologySystem_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
