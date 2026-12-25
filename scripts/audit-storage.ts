import { PrismaClient } from "@prisma/client";
import { runStorageAuditCli } from "@/lib/services/storage-audit/cli";

void runStorageAuditCli(process.argv.slice(2), {
    workingDirectory: process.cwd(),
    // Prisma's own logging is off because its messages can include the database host.
    createClient: () => new PrismaClient({ log: [], errorFormat: "minimal" }),
    writeOutput: (text) => process.stdout.write(`${text}\n`),
    writeDiagnostic: (text) => process.stderr.write(`${text}\n`),
}).then((exitCode) => {
    process.exitCode = exitCode;
});
