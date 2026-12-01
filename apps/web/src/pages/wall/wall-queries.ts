import type { WallTag } from "@hackhtu/contracts";
import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

import type { WallPostsResponse, WallSort } from "./types";

export interface WallPostsParams {
  page: number;
  pageSize: number;
  q?: string;
  tag?: WallTag;
  sort: WallSort;
}

/** 树洞墙与首页动态共用的列表 key：参数一致即命中同一份缓存。 */
export const wallPostsQueryKey = (params: WallPostsParams) =>
  [
    "wall-posts",
    params.page,
    params.q ?? "",
    params.tag ?? "all",
    params.sort,
    params.pageSize,
  ] as const;

/**
 * 树洞墙与首页动态共用的列表查询：
 * 相同参数命中同一份缓存，staleTime 内在两个页面间切换不再重复请求；
 * 点赞/评论的失效逻辑走 ["wall-posts"] 前缀，两个页面同步更新。
 */
export const useWallPosts = (params: WallPostsParams) =>
  useQuery({
    queryKey: wallPostsQueryKey(params),
    queryFn: async (): Promise<WallPostsResponse> => {
      const res = await api.wall.posts.$get({
        query: {
          page: String(params.page),
          pageSize: String(params.pageSize),
          q:
            params.q !== undefined && params.q.length > 0
              ? params.q
              : undefined,
          tag: params.tag,
          sort: params.sort,
        },
      });

      if (!res.ok) {
        throw new Error("树洞墙加载失败");
      }

      return await res.json();
    },
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  });
