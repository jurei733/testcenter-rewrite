import { createHash } from "node:crypto";
import type { CreateProofOfWorkChallengeResponse, ProofOfWorkSolution } from "@testcenter-rewrite-app/contracts";

export const solveProofOfWork = (
  challenge: Pick<
    CreateProofOfWorkChallengeResponse,
    "challenge" | "salt" | "maxNumber" | "token"
  >
): ProofOfWorkSolution => {
  for (let number = 0; number <= challenge.maxNumber; number += 1) {
    if (
      createHash("sha256")
        .update(`${challenge.salt}${number}`, "utf8")
        .digest("hex") === challenge.challenge
    ) {
      return { token: challenge.token, number };
    }
  }
  throw new Error("Proof-of-work fixture challenge was not solvable.");
};
