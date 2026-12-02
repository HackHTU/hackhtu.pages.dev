import { ArrowRightIcon, ChatCircleDotsIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { Reveal } from "@/components/reveal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

import { readLikedIds, writeLikedIds } from "../wall/likes";
import { PostDetailDialog } from "../wall/post-detail";
import { WallPostRow } from "../wall/post-item";
import type { WallPost, WallPostsResponse } from "../wall/types";
import { likeWallPost, useWallMutations } from "../wall/use-wall-mutations";
import { useWallPosts } from "../wall/wall-queries";

/** 首页展示的最新动态条数（2×3 卡片网格）。 */
const PAGE_SIZE = 6;

interface SiteComment {
  id: number;
  nickname: string;
  body: string;
  createdAt: string;
}

/** 首页动态项：树洞墙帖子或意见反馈留言。 */
type FeedItem =
  | { kind: "wall"; post: WallPost }
  | { kind: "feedback"; comment: SiteComment };

/** 意见反馈没有点赞和评论，卡片只展示内容。 */
const FeedbackCard = ({ comment }: { comment: SiteComment }) => (
  <article className="border-border bg-card flex flex-col rounded-2xl border p-5 shadow-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="secondary">反馈</Badge>
      <span className="text-sm font-semibold">{comment.nickname}</span>
      <time className="text-muted-foreground ml-auto text-xs">
        {comment.createdAt}
      </time>
    </div>
    <p className="text-muted-foreground mt-3 line-clamp-5 flex-1 text-sm leading-7 break-words whitespace-pre-wrap">
      {comment.body}
    </p>
  </article>
);

/**
 * 首页「最新动态」：树洞墙全部帖子和意见反馈留言按时间混排，
 * 帖子保留点赞、评论与详情弹窗，反馈仅展示。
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
    sort: "latest",
  });

  const feedbackQuery = useQuery({
    queryKey: ["feedback", 1],
    queryFn: async () => {
      const res = await api.comments.$get({
        query: { page: "1", pageSize: String(PAGE_SIZE) },
      });

      if (!res.ok) {
        throw new Error("反馈加载失败");
      }

      return await res.json();
    },
  });

  const posts = postsQuery.data?.items ?? [];

  const feedItems = useMemo<FeedItem[]>(() => {
    const wall: FeedItem[] = (postsQuery.data?.items ?? []).map((post) => ({
      kind: "wall",
      post,
    }));

    const feedback: FeedItem[] = (feedbackQuery.data?.items ?? []).map(
      (comment) => ({ kind: "feedback", comment })
    );

    const timeOf = (item: FeedItem) =>
      item.kind === "wall" ? item.post.createdAt : item.comment.createdAt;

    return [...wall, ...feedback]
      .toSorted((a, b) => timeOf(b).localeCompare(timeOf(a)))
      .slice(0, PAGE_SIZE);
  }, [postsQuery.data, feedbackQuery.data]);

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
            <h2 className="text-3xl font-semibold">最新动态</h2>
          </div>
          <Button asChild variant="ghost" size="sm" className="shrink-0">
            <Link to="/pages/wall">
              去树洞墙
              <ArrowRightIcon size={16} aria-hidden="true" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {postsQuery.isLoading || feedbackQuery.isLoading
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
          !feedbackQuery.isLoading &&
          !postsQuery.isError &&
          feedItems.length === 0 ? (
            <Card className="md:col-span-2 lg:col-span-3">
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <ChatCircleDotsIcon
                  size={32}
                  aria-hidden="true"
                  className="text-muted-foreground"
                />
                <CardTitle>还没有动态，来抢首发评论</CardTitle>
                <CardDescription className="max-w-md">
                  树洞墙的帖子和工具更新会第一时间出现在这里。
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

          {feedItems.map((item) =>
            item.kind === "wall" ? (
              <WallPostRow
                key={`wall-${item.post.id}`}
                post={item.post}
                variant="card"
                liked={likedIds.has(item.post.id)}
                likeCount={item.post.likeCount}
                isLiking={
                  likeMutation.isPending &&
                  likeMutation.variables === item.post.id
                }
                onLike={(id) => {
                  likeMutation.mutate(id);
                }}
                onOpen={(opened) => {
                  setCommentError(undefined);
                  setSelectedId(opened.id);
                }}
              />
            ) : (
              <FeedbackCard
                key={`feedback-${item.comment.id}`}
                comment={item.comment}
              />
            )
          )}
        </div>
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
