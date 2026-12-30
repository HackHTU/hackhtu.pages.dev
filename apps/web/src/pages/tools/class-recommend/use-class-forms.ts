import { createClassBodySchema, reviewBodySchema } from "@hackhtu/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback } from "react";
import { useForm, useWatch } from "react-hook-form";

/** 选课推荐页的两张表单（写评价 / 新增课程）与验证码 token 的接线。 */

export const useClassForms = () => {
  const form = useForm({
    resolver: zodResolver(reviewBodySchema),
    defaultValues: { attitude: 0, comment: "", turnstileToken: "" },
  });

  const createForm = useForm({
    resolver: zodResolver(createClassBodySchema),
    defaultValues: {
      name: "",
      credits: null,
      hours: null,
      category: "博约经典",
      method: "线下",
      teacherName: "",
      turnstileToken: "",
    },
  });

  const createTurnstileToken = useWatch({
    control: createForm.control,
    name: "turnstileToken",
  });

  const attitude = useWatch({ control: form.control, name: "attitude" });

  const turnstileToken = useWatch({
    control: form.control,
    name: "turnstileToken",
  });

  const handleTurnstileToken = useCallback(
    (token: string | null) => {
      form.setValue("turnstileToken", token ?? "", { shouldValidate: true });
    },
    [form]
  );

  const handleCreateTurnstileToken = useCallback(
    (token: string | null) => {
      createForm.setValue("turnstileToken", token ?? "", {
        shouldValidate: true,
      });
    },
    [createForm]
  );

  return {
    form,
    createForm,
    attitude,
    turnstileToken,
    createTurnstileToken,
    handleTurnstileToken,
    handleCreateTurnstileToken,
  };
};
