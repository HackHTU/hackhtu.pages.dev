import { useMemo } from "react";

import { insightForSummary } from "./insight";
import type { ClassRow, SortKey } from "./types";

/** 课程列表的筛选、排序与分页，全部在前端内存里算。 */
export const useCourseFilter = ({
  classes,
  sort,
  debouncedQuery,
  category,
  method,
  page,
  pageSize,
}: {
  classes: ClassRow[];
  sort: SortKey;
  debouncedQuery: string;
  category: string;
  method: string;
  page: number;
  pageSize: number;
}) => {
  const filteredClasses = useMemo(
    () =>
      classes
        .filter((course) => {
          const matchQuery = `${course.name} ${course.teacherName ?? ""} ${
            course.category
          } ${course.method}`
            .toLowerCase()
            .includes(debouncedQuery.toLowerCase());

          return (
            matchQuery &&
            (category === "全部分类" || course.category === category) &&
            (method === "全部方式" || course.method === method)
          );
        })
        .toSorted((a, b) => {
          const aInsight = insightForSummary(a);
          const bInsight = insightForSummary(b);

          if (sort === "reviews") {
            return (
              bInsight.reviewCount - aInsight.reviewCount ||
              (bInsight.score ?? -1) - (aInsight.score ?? -1)
            );
          }

          if (sort === "credits") {
            return (
              (b.credits ?? 0) - (a.credits ?? 0) ||
              (bInsight.score ?? -1) - (aInsight.score ?? -1)
            );
          }

          return (
            (bInsight.reviewCount > 0 ? 1 : 0) -
              (aInsight.reviewCount > 0 ? 1 : 0) ||
            (bInsight.score ?? -1) - (aInsight.score ?? -1) ||
            bInsight.reviewCount - aInsight.reviewCount
          );
        }),
    [category, classes, debouncedQuery, method, sort]
  );

  const categories = [
    "全部分类",
    ...new Set(classes.map((course) => course.category)),
  ];

  const methods = [
    "全部方式",
    ...new Set(classes.map((course) => course.method)),
  ];

  const pageCount = Math.max(1, Math.ceil(filteredClasses.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  const visibleCourses = filteredClasses.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const pageNumbers = Array.from(
    { length: pageCount },
    (_, index) => index + 1
  ).filter(
    (number) =>
      pageCount <= 5 ||
      number === 1 ||
      number === pageCount ||
      Math.abs(number - currentPage) <= 1
  );

  return {
    filteredClasses,
    categories,
    methods,
    pageCount,
    currentPage,
    visibleCourses,
    pageNumbers,
  };
};
