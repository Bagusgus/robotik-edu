import { useAuth } from "@clerk/react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { Me } from "@/lib/types";

export function useMe() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const query = useQuery({
    queryKey: ["me", userId],
    queryFn: () => apiGet<Me>("/me"),
    enabled: !!isLoaded && !!isSignedIn,
    staleTime: 30_000,
  });
  return { me: query.data, isLoading: query.isLoading, isError: query.isError, isLoaded, isSignedIn: !!isSignedIn };
}
