CREATE TABLE "home_visit_creation_receipts" (
    "key" UUID NOT NULL,
    "scopeHash" CHAR(64) NOT NULL,
    "fingerprint" CHAR(64) NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,

    CONSTRAINT "home_visit_creation_receipts_pkey" PRIMARY KEY ("key")
);
