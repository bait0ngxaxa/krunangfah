CREATE TABLE "counseling_creation_receipts" (
    "key" UUID NOT NULL,
    "scopeHash" CHAR(64) NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,

    CONSTRAINT "counseling_creation_receipts_pkey" PRIMARY KEY ("key")
);
