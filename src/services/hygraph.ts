const HYGRAPH_URL = process.env.EXPO_PUBLIC_HYGRAPH_URL;

interface GraphQLResponse<T> {
  data?: T;
  errors?: {
    message: string;
  }[];
}

export const hygraphRequest = async <T>(
  query: string,
  variables: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> => {
  if (!HYGRAPH_URL) {
    throw new Error("Hygraph API endpoint is missing.");
  }

  const response = await fetch(HYGRAPH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables,
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Hygraph request failed: ${response.status}`);
  }

  const result: GraphQLResponse<T> = await response.json();

  if (result.errors?.length) {
    throw new Error(result.errors[0].message);
  }

  if (!result.data) {
    throw new Error("No data received from Hygraph.");
  }

  return result.data;
};
