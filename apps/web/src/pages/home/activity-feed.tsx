import type { WallTag } from "@hackhtu/contracts";
import { ArrowRightIcon, ChatCircleDotsIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Reveal } from "@/components/reveal";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";

import { readLikedIds, writeLikedIds } from "../wall/likes";
import { PostDetailDialog } from "../wall/post-detail";
import { WallPostRow } from "../wall/post-item";
import type { WallPostsResponse } from "../wall/types";
import { likeWallPost, useWallMutations } from "../wall/use-wall-mutations";
import { useWallPosts } from "../wall/wall-queries";

/** 首页展示的最新动态条数（2×3 卡片网格）。 */
const PAGE_SIZE = 6;

const TOOL_TAG: WallTag = "工具动态";

/**
 * 首页「工具最新动态」：直接复用树洞墙的数据和交互
 * （tag=工具动态 的帖子），点赞、评论与墙上一致。
 */
export const ActivityFeed = () => {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const [likedIds, setLikedIds] = useState<Set<number>>(
    () => new Set(readLikedIds())
  );

  const { createComment, commentError, setCommentError } = useWallMutations();

  const postsQuery = useWallPosts({
    page: 1,
    pageSize: PAGE_SIZE,
    tag: TOOL_TAG,
    sort: "latest",
  });

  const posts = postsQuery.data?.items ?? [];

  const selectedPost = posts.find((post) => post.id === selectedId) ?? null;

  const commentMutation = useMutation({
    mutationFn: async ({
      postId,
      values,
    }: {
      postId: number;
      values: { nickname: string; body: string; turnstileToken: string };
    }) => await createComment(postId, values),
    onSuccess: async (_ok, postId) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["wall-comments", postId],
        }),
        queryClient.invalidateQueries({ queryKey: ["wall-posts"] }),
      ]);
    },
  });

  const likeMutation = useMutation({
    mutationFn: likeWallPost,
    onSuccess: (count, id) => {
      if (count === null) {
        return;
      }

      queryClient.setQueriesData<WallPostsResponse>(
        { queryKey: ["wall-posts"] },
        (previous) => {
          if (previous === undefined) {
            return previous;
          }

          return {
            ...previous,
            items: previous.items.map((item) =>
              item.id === id ? { ...item, likeCount: count } : item
            ),
          };
        }
      );

      setLikedIds((current) => {
        const next = new Set(current);
        next.add(id);
        writeLikedIds(next);

        return next;
      });
    },
  });

  return (
    <section className="px-6 py-16">
      <Reveal className="mx-auto max-w-6xl">
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-semibold">工具最新动态</h2>
            <p className="text-muted-foreground mt-2 text-sm">
              新工具、新功能、修了什么，都在这里。点进任何一条都能直接评论。
            </p>
          </div>
          <Button asChild variant="ghost" size="sm" className="shrink-0">
            <Link to="/pages/wall">
              去树洞墙
              <ArrowRightIcon size={16} aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {postsQuery.isLoading
            ? Array.from({ length: 3 }, (_, index) => (
                <Card key={index} className="aspect-[4/3]" />
              ))
            : null}

          {postsQuery.isError ? (
            <Card className="md:col-span-2 lg:col-span-3">
              <CardTitle>动态加载失败</CardTitle>
              <CardDescription>请稍后重试。</CardDescription>
            </Card>
          ) : null}

          {!postsQuery.isLoading &&
          !postsQuery.isError &&
          posts.length === 0 ? (
            <Card className="md:col-span-2 lg:col-span-3">
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <ChatCircleDotsIcon
                  size={32}
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
                <CardTitle>还没有动态，来抢首发评论</CardTitle>
                <CardDescription className="max-w-md">
                  工具的更新和玩法会第一时间发在这里。
                </CardDescription>
                <Button asChild variant="outline" size="sm" className="mt-1">
                  <a
                    href="https://t.me/+UkcPLjqd8y9mYmU1"
                    target="_blank"
                    rel="noreferrer"
                  >
                    加入 Telegram 群，第一时间知道上新
                  </a>
                </Button>
              </div>
            </Card>
          ) : null}

          {posts.map((post) => (
            <WallPostRow
              key={post.id}
              post={post}
              variant="card"
              liked={likedIds.has(post.id)}
              likeCount={post.likeCount}
              isLiking={
                likeMutation.isPending && likeMutation.variables === post.id
              }
              onLike={(id) => {
                likeMutation.mutate(id);
              }}
              onOpen={(opened) => {
                setCommentError(undefined);
                setSelectedId(opened.id);
              }}
            />
          ))}
        </div>

        {posts.length === 0 ? null : (
          <p className="text-muted-foreground mt-4 flex items-center gap-2 text-xs">
            <ChatCircleDotsIcon size={14} aria-hidden="true" />
            评论不需要登录，通过人机验证即可发送。
          </p>
        )}
      </Reveal>

      <PostDetailDialog
        post={selectedPost}
        onClose={() => {
          setSelectedId(null);
          setCommentError(undefined);
        }}
        liked={selectedPost !== null && likedIds.has(selectedPost.id)}
        likeCount={selectedPost?.likeCount ?? 0}
        onLike={(id) => {
          likeMutation.mutate(id);
        }}
        onComment={async (postId, values) =>
          await commentMutation.mutateAsync({ postId, values })
        }
        isCommenting={commentMutation.isPending}
        commentError={commentError}
      />
    </section>
  );
};
