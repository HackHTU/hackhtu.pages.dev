import { useInfiniteQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

export const useCourseReviews = (classId: number | undefined) =>
  useInfiniteQuery({
    queryKey: ["reviews", classId],
    enabled: classId !== undefined,
    initialPageParam: "",
    queryFn: async ({ pageParam }) => {
      const res = await api.classes[":id"].reviews.$get({
        param: { id: String(classId) },
        query: { limit: "50", cursor: pageParam || undefined },
      });

      if (!res.ok) {
        throw new Error("评价加载失败");
      }

      return {
        items: await res.json(),
        nextCursor: res.headers.get("X-Next-Cursor") ?? undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
