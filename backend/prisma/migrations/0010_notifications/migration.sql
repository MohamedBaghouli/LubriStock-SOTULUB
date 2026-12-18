-- CreateEnum
CREATE TYPE "CategorieNotification" AS ENUM ('STOCK', 'LOT', 'DEMANDE', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "PrioriteNotification" AS ENUM ('INFO', 'IMPORTANTE', 'CRITIQUE');

-- CreateEnum
CREATE TYPE "MotifArchive" AS ENUM ('MASQUEE', 'RESOLUE');

-- CreateTable
CREATE TABLE "NotificationSignal" (
    "id" SERIAL NOT NULL,
    "destinataire_id" INTEGER NOT NULL,
    "cle" TEXT NOT NULL,

    CONSTRAINT "NotificationSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" INTEGER NOT NULL,
    "destinataire_id" INTEGER NOT NULL,
    "role" "Role" NOT NULL,
    "categorie" "CategorieNotification" NOT NULL,
    "priorite" "PrioriteNotification" NOT NULL,
    "titre" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lien" TEXT NOT NULL,
    "source_id" INTEGER NOT NULL,
    "version" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vue_le" TIMESTAMP(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationArchive" (
    "id" INTEGER NOT NULL,
    "destinataire_id" INTEGER NOT NULL,
    "role" "Role" NOT NULL,
    "categorie" "CategorieNotification" NOT NULL,
    "priorite" "PrioriteNotification" NOT NULL,
    "titre" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lien" TEXT NOT NULL,
    "source_id" INTEGER NOT NULL,
    "version" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vue_le" TIMESTAMP(3),
    "motif" "MotifArchive" NOT NULL,
    "archivee_le" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationArchive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationSignal_destinataire_id_cle_key" ON "NotificationSignal"("destinataire_id", "cle");

-- CreateIndex
CREATE INDEX "Notification_destinataire_id_created_at_id_idx" ON "Notification"("destinataire_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "Notification_destinataire_id_vue_le_idx" ON "Notification"("destinataire_id", "vue_le");

-- CreateIndex
CREATE INDEX "NotificationArchive_motif_archivee_le_idx" ON "NotificationArchive"("motif", "archivee_le");

-- CreateIndex
CREATE INDEX "NotificationArchive_destinataire_id_created_at_id_idx" ON "NotificationArchive"("destinataire_id", "created_at", "id");

-- CreateIndex
CREATE INDEX "NotificationArchive_destinataire_id_vue_le_idx" ON "NotificationArchive"("destinataire_id", "vue_le");

-- AddForeignKey
ALTER TABLE "NotificationSignal" ADD CONSTRAINT "NotificationSignal_destinataire_id_fkey" FOREIGN KEY ("destinataire_id") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_destinataire_id_fkey" FOREIGN KEY ("destinataire_id") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationArchive" ADD CONSTRAINT "NotificationArchive_destinataire_id_fkey" FOREIGN KEY ("destinataire_id") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

