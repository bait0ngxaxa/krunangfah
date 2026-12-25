-- CreateEnum
CREATE TYPE "UploadType" AS ENUM ('worksheet', 'home_visit_photo');

-- CreateTable
CREATE TABLE "upload_deletion_tombstones" (
    "uploadType" "UploadType" NOT NULL,
    "requestId" UUID NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "upload_deletion_tombstones_pkey" PRIMARY KEY ("uploadType","requestId")
);

