// One queue per service instance. Run IDs in other sessions can proceed independently.
export function createRunMutationQueue() {
  const testRunMutationTails = new Map<string, Promise<void>>();
  const serializeTestRunMutation = async <Result>(
    testRunId: string,
    mutation: () => Promise<Result>
  ): Promise<Result> => {
    const previousMutation =
      testRunMutationTails.get(testRunId) ?? Promise.resolve();
    let releaseMutation: () => void = () => undefined;
    const currentMutation = new Promise<void>(resolvePromise => {
      releaseMutation = resolvePromise;
    });
    testRunMutationTails.set(testRunId, currentMutation);
    await previousMutation;

    try {
      return await mutation();
    } finally {
      releaseMutation();
      if (testRunMutationTails.get(testRunId) === currentMutation) {
        testRunMutationTails.delete(testRunId);
      }
    }
  };
  return serializeTestRunMutation;
}

export type SerializeTestRunMutation = ReturnType<typeof createRunMutationQueue>;
