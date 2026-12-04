CREATE TABLE "_ProjectCoOwners" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_ProjectCoOwners_AB_pkey" PRIMARY KEY ("A", "B")
);

CREATE INDEX "_ProjectCoOwners_B_index" ON "_ProjectCoOwners"("B");

ALTER TABLE "_ProjectCoOwners" ADD CONSTRAINT "_ProjectCoOwners_A_fkey"
    FOREIGN KEY ("A") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "_ProjectCoOwners" ADD CONSTRAINT "_ProjectCoOwners_B_fkey"
    FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
