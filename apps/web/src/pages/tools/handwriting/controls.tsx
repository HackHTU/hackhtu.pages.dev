import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

import type { HandwritingSettings } from "./engine";

type SettingsField = keyof HandwritingSettings;

interface NumericSetting {
  key: SettingsField;
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}

const numericSettings: NumericSetting[] = [
  { key: "fontSize", label: "字大小", min: 20, max: 56, unit: "px" },
  { key: "lineSpacing", label: "行距", min: 32, max: 88, unit: "px" },
  { key: "wordSpacing", label: "字距", min: 0, max: 12, unit: "px" },
  { key: "lineSpacingSigma", label: "行距变化", min: 0, max: 8, step: 0.5 },
  { key: "fontSizeSigma", label: "字大小变化", min: 0, max: 5, step: 0.5 },
  { key: "wordSpacingSigma", label: "字距变化", min: 0, max: 5, step: 0.5 },
  { key: "perturbXSigma", label: "笔画横向变化", min: 0, max: 4, step: 0.1 },
  { key: "perturbYSigma", label: "笔画纵向变化", min: 0, max: 4, step: 0.1 },
  {
    key: "perturbThetaSigma",
    label: "笔画倾斜变化",
    min: 0,
    max: 0.08,
    step: 0.005,
  },
  { key: "inkDepthSigma", label: "墨色变化", min: 0, max: 32, step: 1 },
  {
    key: "strikethroughProbability",
    label: "涂改概率",
    min: 0,
    max: 0.2,
    step: 0.01,
  },
];

const marginSettings: NumericSetting[] = [
  { key: "topMargin", label: "上边距", min: 40, max: 240, unit: "px" },
  { key: "rightMargin", label: "右边距", min: 40, max: 240, unit: "px" },
  { key: "bottomMargin", label: "下边距", min: 40, max: 240, unit: "px" },
  { key: "leftMargin", label: "左边距", min: 40, max: 240, unit: "px" },
];

const FieldSlider = ({
  field,
  settings,
  onChange,
}: {
  field: NumericSetting;
  settings: HandwritingSettings;
  onChange: (key: SettingsField, value: number) => void;
}) => {
  const value = Number(settings[field.key]);
  const labelId = `handwriting-${field.key}-label`;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold" id={labelId}>
          {field.label}
        </span>
        <span className="text-muted-foreground font-mono text-sm tabular-nums">
          {value}
          {field.unit ? ` ${field.unit}` : ""}
        </span>
      </div>
      <Slider
        aria-labelledby={labelId}
        max={field.max}
        min={field.min}
        onValueChange={(values) => {
          const [next] = values;

          if (next !== undefined) {
            onChange(field.key, next);
          }
        }}
        step={field.step ?? 1}
        value={[value]}
      />
    </div>
  );
};

const SettingGroup = ({
  title,
  fields,
  settings,
  onChange,
}: {
  title: string;
  fields: NumericSetting[];
  settings: HandwritingSettings;
  onChange: (key: SettingsField, value: number) => void;
}) => (
  <fieldset className="space-y-5">
    <legend className="text-base font-semibold">{title}</legend>
    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
      {fields.map((field) => (
        <FieldSlider
          field={field}
          key={field.key}
          onChange={onChange}
          settings={settings}
        />
      ))}
    </div>
  </fieldset>
);

const BackgroundImageControl = ({
  backgroundThumbUrl,
  backgroundFileName,
  backgroundError,
  onFileChange,
}: {
  backgroundThumbUrl: string | null;
  backgroundFileName: string | null;
  backgroundError: string | null;
  onFileChange: (file: File | null) => void | Promise<void>;
}) => (
  <div className="space-y-3">
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor="handwriting-background-image">背景图</Label>
      {backgroundThumbUrl ? (
        <button
          className="text-muted-foreground hover:text-foreground text-xs underline-offset-2 hover:underline"
          onClick={() => {
            void onFileChange(null);
          }}
          type="button"
        >
          清除
        </button>
      ) : null}
    </div>
    <div className="flex items-center gap-3">
      {backgroundThumbUrl ? (
        <img
          alt={
            backgroundFileName
              ? `背景图预览：${backgroundFileName}`
              : "背景图预览"
          }
          className="border-border h-14 w-20 shrink-0 rounded-lg border object-cover"
          src={backgroundThumbUrl}
        />
      ) : null}
      <input
        accept="image/*"
        className="border-input bg-background text-muted-foreground file:text-foreground file:bg-secondary h-10 w-full rounded-lg border p-1 text-sm file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-1.5 file:text-sm file:font-medium"
        id="handwriting-background-image"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          event.target.value = "";
          void onFileChange(file);
        }}
        type="file"
      />
    </div>
    {backgroundError ? (
      <p className="text-destructive text-xs leading-5" role="alert">
        {backgroundError}
      </p>
    ) : null}
    <p className="text-muted-foreground text-xs leading-5">
      背景图按页面尺寸等比裁切铺满整页，字迹叠加其上；图片仅保存在当前页面内存中，不会上传到服务器。
    </p>
  </div>
);

export const HandwritingControls = ({
  settings,
  onChange,
  backgroundThumbUrl,
  backgroundFileName,
  backgroundError,
  onBackgroundFileChange,
}: {
  settings: HandwritingSettings;
  onChange: (key: SettingsField, value: number | string) => void;
  backgroundThumbUrl: string | null;
  backgroundFileName: string | null;
  backgroundError: string | null;
  onBackgroundFileChange: (file: File | null) => void | Promise<void>;
}) => (
  <div className="space-y-8">
    <fieldset className="space-y-4">
      <legend className="text-base font-semibold">纸张与边距</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="handwriting-paper-size">纸张尺寸</Label>
          <select
            className="border-input bg-background focus-visible:ring-ring h-10 w-full rounded-lg border px-3 text-sm outline-none focus-visible:ring-2"
            id="handwriting-paper-size"
            onChange={(event) => {
              const [width, height] = event.target.value.split("x").map(Number);
              onChange("width", width ?? settings.width);
              onChange("height", height ?? settings.height);
            }}
            value={`${settings.width}x${settings.height}`}
          >
            <option value="1240x1754">A4 纵向</option>
            <option value="1754x1240">A4 横向</option>
            <option value="1275x1650">Letter 纵向</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="handwriting-paper-background">纸张背景</Label>
          <select
            className="border-input bg-background focus-visible:ring-ring h-10 w-full rounded-lg border px-3 text-sm outline-none focus-visible:ring-2"
            id="handwriting-paper-background"
            onChange={(event) => {
              onChange("paperBackground", event.target.value);
            }}
            value={settings.paperBackground}
          >
            <option value="blank">空白</option>
            <option value="ruled">单线纸</option>
            <option value="grid">作文格</option>
            <option value="letterhead">河师大信头</option>
            <option value="custom">自定义图片</option>
          </select>
        </div>
      </div>
      {settings.paperBackground === "custom" ? (
        <BackgroundImageControl
          backgroundError={backgroundError}
          backgroundFileName={backgroundFileName}
          backgroundThumbUrl={backgroundThumbUrl}
          onFileChange={onBackgroundFileChange}
        />
      ) : null}
      {settings.paperBackground === "grid" ? (
        <p className="text-muted-foreground text-xs leading-5">
          作文格模式：每个汉字占一格、写在格子正中；英文与数字按半格宽排列，写满自动换行。
        </p>
      ) : null}
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        {marginSettings.map((field) => (
          <FieldSlider
            field={field}
            key={field.key}
            onChange={onChange}
            settings={settings}
          />
        ))}
      </div>
    </fieldset>

    <fieldset className="space-y-4">
      <legend className="text-base font-semibold">字迹样式</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="handwriting-font-family">字体</Label>
          <select
            className="border-input bg-background focus-visible:ring-ring h-10 w-full rounded-lg border px-3 text-sm outline-none focus-visible:ring-2"
            id="handwriting-font-family"
            onChange={(event) => {
              onChange("fontFamily", event.target.value);
            }}
            value={settings.fontFamily}
          >
            <option value="青叶手写体">青叶手写体</option>
            <option value="云烟体">云烟体</option>
            <option value="华阳手写体">华阳手写体</option>
            <option value="李国夫手写体">李国夫手写体</option>
            <option value="神韵英子楷书">神韵英子楷书</option>
            <option value="serif">系统衬线字体</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="handwriting-ink-color">墨色</Label>
            <input
              className="border-input bg-background focus-visible:ring-ring h-10 w-full cursor-pointer rounded-lg border p-1 focus-visible:ring-2"
              id="handwriting-ink-color"
              onChange={(event) => {
                onChange("inkColor", event.target.value);
              }}
              type="color"
              value={settings.inkColor}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="handwriting-paper-color">纸张颜色</Label>
            <input
              className="border-input bg-background focus-visible:ring-ring h-10 w-full cursor-pointer rounded-lg border p-1 focus-visible:ring-2"
              id="handwriting-paper-color"
              onChange={(event) => {
                onChange("paperColor", event.target.value);
              }}
              type="color"
              value={settings.paperColor}
            />
          </div>
        </div>
      </div>
      <SettingGroup
        fields={numericSettings}
        onChange={onChange}
        settings={settings}
        title="细节变化"
      />
    </fieldset>
  </div>
);
