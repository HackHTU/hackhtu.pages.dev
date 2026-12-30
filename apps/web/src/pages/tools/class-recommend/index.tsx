import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { api } from "@/lib/api";

import { readClassCart, writeClassCart } from "./cart";
import type { CartItem } from "./cart";
import { CartPanel } from "./cart-panel";
import { CourseDetailDialog } from "./course-detail-dialog";
import { CourseList } from "./course-list";
import { CreateClassDialog } from "./create-class-dialog";
import { FiltersHeader } from "./filters-header";
import { insightForSummary } from "./insight";
import { RankingSidebar } from "./ranking-sidebar";
import { SearchSection } from "./search-section";
import type { ClassRow, SortKey } from "./types";
import { useClassForms } from "./use-class-forms";
import { useCourseFilter } from "./use-course-filter";
import { useCourseReviews } from "./use-course-reviews";
import { useRecommendMutations } from "./use-recommend-mutations";

export const ClassRecommendPage = () => {
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<SortKey>("recommendation");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部分类");
  const [method, setMethod] = useState("全部方式");
  const [selected, setSelected] = useState<ClassRow | null>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [createTurnstileKey, setCreateTurnstileKey] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  // 选课清单保存在浏览器里，只作为选课时的对照，不上传服务器。
  const [cartItems, setCartItems] = useState<CartItem[]>(() => readClassCart());

  useEffect(() => {
    writeClassCart(cartItems);
  }, [cartItems]);

  const toggleCartItem = useCallback((course: ClassRow) => {
    setCartItems((items) =>
      items.some((item) => item.id === course.id)
        ? items.filter((item) => item.id !== course.id)
        : [
            ...items,
            {
              id: course.id,
              name: course.name,
              credits: course.credits,
              hours: course.hours,
              category: course.category,
              method: course.method,
              college: course.college ?? null,
              teacherName: course.teacherName ?? null,
            },
          ]
    );
  }, []);

  const cartIds = useMemo(
    () => new Set(cartItems.map((item) => item.id)),
    [cartItems]
  );

  // 搜索关键词防抖，避免每敲一个字就把整个课程列表重算一遍。
  const debouncedQuery = useDebouncedValue(query, 250);

  const classesQuery = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const res = await api.classes.$get();

      if (!res.ok) {
        throw new Error("课程列表加载失败");
      }

      return await res.json();
    },
  });

  const reviewsQuery = useCourseReviews(selected?.id);

  const {
    form,
    createForm,
    attitude,
    turnstileToken,
    createTurnstileToken,
    handleTurnstileToken,
    handleCreateTurnstileToken,
  } = useClassForms();

  const { submitReview, createClass } = useRecommendMutations({
    queryClient,
    form,
    createForm,
    selected,
    setSelected,
    setShowReviewForm,
    setShowCreateClass,
    setTurnstileKey,
    setCreateTurnstileKey,
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelected(null);
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const classes = useMemo(() => classesQuery.data ?? [], [classesQuery.data]);

  const {
    filteredClasses,
    categories,
    methods,
    pageCount,
    currentPage,
    visibleCourses,
    pageNumbers,
  } = useCourseFilter({
    classes,
    sort,
    debouncedQuery,
    category,
    method,
    page,
    pageSize,
  });

  const selectedReviews =
    reviewsQuery.data?.pages.flatMap((reviewPage) => reviewPage.items) ?? [];

  const selectedCourse =
    classes.find((course) => course.id === selected?.id) ?? selected;

  const selectedInsight = insightForSummary(selectedCourse ?? {});
  const topCourses = filteredClasses.slice(0, 3);

  return (
    <main className="mx-auto max-w-7xl px-6 pt-6 pb-24 sm:pt-8">
      <SearchSection
        query={query}
        setQuery={setQuery}
        setPage={setPage}
        category={category}
        setCategory={setCategory}
        method={method}
        setMethod={setMethod}
        categories={categories}
        methods={methods}
      />

      <section
        className="mt-14 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]"
        aria-labelledby="course-list-heading"
      >
        <div>
          <FiltersHeader
            sort={sort}
            setSort={setSort}
            setPage={setPage}
            setShowCreateClass={setShowCreateClass}
          />

          <CourseList
            classesQuery={classesQuery}
            selected={selected}
            setSelected={setSelected}
            setShowReviewForm={setShowReviewForm}
            filteredClasses={filteredClasses}
            visibleCourses={visibleCourses}
            pageSize={pageSize}
            setPageSize={setPageSize}
            setPage={setPage}
            pageCount={pageCount}
            currentPage={currentPage}
            pageNumbers={pageNumbers}
            cartIds={cartIds}
            onToggleCart={toggleCartItem}
          />
        </div>

        <div className="space-y-6">
          <RankingSidebar topCourses={topCourses} setSelected={setSelected} />
          <CartPanel
            items={cartItems}
            onRemove={(id) => {
              setCartItems((items) => items.filter((item) => item.id !== id));
            }}
            onClear={() => {
              setCartItems([]);
            }}
          />
        </div>
      </section>

      <CourseDetailDialog
        selected={selected}
        onClose={() => {
          setSelected(null);
        }}
        insight={selectedInsight}
        reviews={selectedReviews}
        reviewsLoading={reviewsQuery.isLoading}
        hasMoreReviews={reviewsQuery.hasNextPage}
        loadingMoreReviews={reviewsQuery.isFetchingNextPage}
        reviewsError={reviewsQuery.isError}
        onLoadMoreReviews={() => {
          if (reviewsQuery.data === undefined) {
            void reviewsQuery.refetch();

            return;
          }

          void reviewsQuery.fetchNextPage();
        }}
        showReviewForm={showReviewForm}
        onToggleReviewForm={() => {
          setShowReviewForm((value) => !value);
        }}
        form={form}
        onSubmit={(values) => {
          submitReview.mutate(values);
        }}
        isPending={submitReview.isPending}
        errorMessage={submitReview.error?.message}
        turnstileToken={turnstileToken}
        onToken={handleTurnstileToken}
        turnstileKey={turnstileKey}
        attitude={attitude}
        inCart={selected !== null && cartIds.has(selected.id)}
        onToggleCart={() => {
          if (selected !== null) {
            toggleCartItem(selected);
          }
        }}
      />

      <CreateClassDialog
        open={showCreateClass}
        onClose={() => {
          setShowCreateClass(false);
        }}
        form={createForm}
        onSubmit={(values) => {
          createClass.mutate(values);
        }}
        isPending={createClass.isPending}
        errorMessage={createClass.error?.message}
        onToken={handleCreateTurnstileToken}
        turnstileKey={createTurnstileKey}
        turnstileToken={createTurnstileToken}
      />
    </main>
  );
};
