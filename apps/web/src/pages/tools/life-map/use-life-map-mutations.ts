import type { QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

import { api } from "@/lib/api";

import { toReviewPayload, toSpotPayload } from "./payloads";
import type { ReviewFormValues, SpotFormValues } from "./payloads";

const errorSchema = z.object({ error: z.string().trim().min(1) });

/** 校园生活地图的提交逻辑：新增地点 + 发表评价，含各自的错误与 Turnstile 重试状态。 */
export const useLifeMapMutations = ({
  queryClient,
}: {
  queryClient: QueryClient;
}) => {
  const [createError, setCreateError] = useState<string | undefined>(undefined);
  const [reviewError, setReviewError] = useState<string | undefined>(undefined);
  const [createTurnstileKey, setCreateTurnstileKey] = useState(0);
  const [reviewTurnstileKey, setReviewTurnstileKey] = useState(0);

  const submitCreate = async (values: SpotFormValues) => {
    const payload = toSpotPayload(values);

    if (payload === null) {
      setCreateError("填写格式有误，请检查链接或字数限制");

      return false;
    }

    setCreateError(undefined);

    try {
      const res = await api.places.spots.$post({ json: payload });

      if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);

        const parsed = errorSchema.safeParse(data);
        setCreateError(
          parsed.success ? parsed.data.error : "提交失败，请重新验证后重试"
        );
        setCreateTurnstileKey((value) => value + 1);

        return false;
      }
    } catch {
      setCreateError("网络连接异常，提交结果未确认。请检查列表后重新验证再试");
      setCreateTurnstileKey((value) => value + 1);

      return false;
    }

    setCreateTurnstileKey((value) => value + 1);
    await queryClient.invalidateQueries({ queryKey: ["place-spots"] });

    return true;
  };

  const submitReview = async (spotId: number, values: ReviewFormValues) => {
    const payload = toReviewPayload(values);

    if (payload === null) {
      setReviewError("填写格式有误，请检查内容");

      return false;
    }

    setReviewError(undefined);

    try {
      const res = await api.places.spots[":id"].reviews.$post({
        param: { id: String(spotId) },
        json: payload,
      });

      if (!res.ok) {
        const data: unknown = await res.json().catch(() => null);

        const parsed = errorSchema.safeParse(data);
        setReviewError(
          parsed.success ? parsed.data.error : "提交失败，请重新验证后重试"
        );
        setReviewTurnstileKey((value) => value + 1);

        return false;
      }
    } catch {
      setReviewError("网络连接异常，提交结果未确认。请检查评价后重新验证再试");
      setReviewTurnstileKey((value) => value + 1);

      return false;
    }

    setReviewTurnstileKey((value) => value + 1);
    await Promise.all([
      queryClient.resetQueries({ queryKey: ["place-reviews", spotId] }),
      queryClient.invalidateQueries({ queryKey: ["place-spots"] }),
    ]);

    return true;
  };

  return {
    submitCreate,
    submitReview,
    createError,
    setCreateError,
    reviewError,
    setReviewError,
    createTurnstileKey,
    reviewTurnstileKey,
  };
};
