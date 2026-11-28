/* ------------------------------------------------------------------
 * 出勤轻松记 · 微信小程序
 * 版权所有 © 2026 dakerclaw，保留所有权利。
 * 本文件属专有软件，未经授权不得复制、修改、分发或用于商业用途。
 * 详见项目根目录 LICENSE 文件。
 * ------------------------------------------------------------------ */

const store = require('../../utils/store.js');
const time = require('../../utils/time.js');
const shiftUtil = require('../../utils/shift.js');
const stats = require('../../utils/stats.js');
const lunar = require('../../utils/lunar.js');
const daySheet = require('../../utils/day-sheet.js');
const { toast, setTabBarHidden } = require('../../utils/ui.js');

const pageConfig = {
  data: {
    ym: '',
    ymText: '',
    currentYm: '',
    canNext: false,

    totalHours: 0,
    totalMinutes: 0,
    totalUnits: '0.00',
    workDays: 0,
    hasCapped: false,
    rows: [], // 当月逐日出勤（升序），用于复制

    // 月历
    calendar: {
      title: '', // 2026年11月
      weekdays: ['一', '二', '三', '四', '五', '六', '日'],
      weeks: [], // 每周 7 格；每日 { day, date, lunar, theme, fillPct, inMonth, isFuture }
      hasPartial: false,
    },
    legend: [], // 图例：[{name, theme}]

    // 当天出勤详情 / 编辑 / 补记弹层（与记工时页共用 utils/day-sheet.js）
    ...daySheet.defaultData(),
  },

  onLoad() {
    const ym = time.currentYm();
    this.setData({ ym: ym, currentYm: ym });
  },

  onShow() {
    setTabBarHidden(this, !!this.data.daySheet.visible);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.load(this.data.ym || time.currentYm());
  },

  onPullDownRefresh() {
    this.load(this.data.ym);
    wx.stopPullDownRefresh();
  },

  onHide() {
    setTabBarHidden(this, false);
    this.setData({ 'daySheet.visible': false, 'recordEdit.visible': false });
  },

  /** 载入某月数据：汇总 + 每日出勤月历 */
  load(ym) {
    const currentYm = time.currentYm();
    let month = String(ym || currentYm);
    if (month > currentYm) month = currentYm; // 不展示未来月份

    const list = store.getRecordsByMonth(month);
    const sum = stats.summarize(list);
    const dayMap = stats.buildDayMap(list);
    const days = Object.keys(dayMap);

    // 出勤日 -> 班次（当日有多个班次取第一个，月历一格只标一种颜色）
    const dayShift = {};
    // 出勤日 -> 当日折合工时（用于按比例填充色块）
    const dayUnits = {};
    days.forEach((d) => {
      dayUnits[d] = time.hoursToUnits(dayMap[d].hours);
    });
    list.forEach((r) => {
      if (!r || !r.date) return;
      if (!dayShift[r.date]) dayShift[r.date] = r.shift || '';
    });

    const calendar = this.buildCalendar(month, dayShift, currentYm, dayUnits);
    calendar.hasAny = days.length > 0;

    // 逐日出勤明细（升序），供「复制当月出勤」使用
    const rows = days
      .sort()
      .map((d) => ({
        date: d,
        hours: dayMap[d].hours,
        units: time.hoursToUnits(dayMap[d].hours).toFixed(2),
        shiftText: dayMap[d].shifts.join('/'),
        rawText: time.durationText(dayMap[d].minutes),
      }));

    this.setData({
      ym: month,
      ymText: time.ymText(month),
      currentYm: currentYm,
      canNext: month < currentYm,
      canPrev: true,
      calendar: calendar,
      legend: this.buildLegend(dayShift),
      hasCapped: list.some((r) => r && r.capped),
      rows: rows,
      totalHours: sum.totalHours,
      totalMinutes: sum.totalMinutes,
      totalUnits: sum.totalUnits.toFixed(2),
      workDays: sum.workDays,
    });
  },

  /* ---------------- 复制当月出勤 ---------------- */

  onCopyMonth() {
    if (!this.data.rows.length) {
      toast('该月份还没有记录');
      return;
    }
    const lines = [];
    lines.push('记工时 · ' + this.data.ymText);
    lines.push('日期\t班次\t真实出勤\t计酬小时\t折合工时');
    this.data.rows.forEach((r) => {
      lines.push(r.date + '\t' + r.shiftText + '\t' + r.rawText + '\t' + r.hours + '\t' + r.units);
    });
    lines.push('');
    lines.push(
      '合计\t' +
        this.data.workDays +
        '天\t' +
        time.durationText(this.data.totalMinutes) +
        '\t' +
        this.data.totalHours +
        '\t' +
        this.data.totalUnits,
    );
    lines.push('（8 小时 = 1 工时，出勤时长不足 1 小时部分已舍去；折合工时按每日工时 ÷ 8 保留两位小数后逐日相加）');
    if (this.data.hasCapped) {
      lines.push('（打卡出勤超出班制上限的，已按上限计入计酬小时：12 小时班制上限 12 小时，8 小时班制上限 8 小时）');
    }

    wx.setClipboardData({
      data: lines.join('\n'),
      success: () => {
        wx.showToast({ title: '已复制当月出勤，可直接粘贴', icon: 'none', duration: 2200 });
      },
      fail: () => toast('复制失败，请重试'),
    });
  },

  /**
   * 构建月历：第一列为星期一
   * 每格：{ day, date, lunar, theme, partial, fillPct, inMonth, isFuture }
   * theme: '' 未出勤不标色 / 'day' 白班 / 'mid' 中班 / 'night' 夜班
   * partial: 当日折合工时不足 1 个（色块填不满整格）
   * fillPct: 色块高度百分比，按当日折合工时比例，满 1 个工时即 100
   */
  buildCalendar(ym, dayShift, currentYm, dayUnits) {
    const parts = String(ym).split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]); // 1-12
    if (!year || !month) {
      return { title: '', weekdays: this.data.calendar.weekdays, weeks: [], hasPartial: false };
    }

    const daysInMonth = new Date(year, month, 0).getDate();
    // JS getDay(): 0=周日...6=周六；换算为周一起始的列号（0=周一 ... 6=周日）
    const firstCol = (new Date(year, month - 1, 1).getDay() + 6) % 7;

    const units = dayUnits || {};
    let hasPartial = false;
    const cells = [];
    // 月首前置空格
    for (let i = 0; i < firstCol; i++) cells.push(null);

    for (let d = 1; d <= daysInMonth; d++) {
      const date = year + '-' + time.pad2(month) + '-' + time.pad2(d);
      const shift = dayShift[date] || '';
      const dayUnit = Number(units[date]) || 0;
      const partial = !!shift && dayUnit > 0 && dayUnit < 1;
      if (partial) hasPartial = true;
      cells.push({
        day: d,
        date: date,
        lunar: lunar.lunarDayText(year, month, d),
        theme: shift ? shiftUtil.themeOf(shift) : '',
        partial: partial,
        fillPct: shift ? Math.min(100, Math.max(0, Math.round(dayUnit * 100))) : 0,
        inMonth: true,
        isFuture: date > this.ymOfToday(),
      });
    }
    // 末尾补齐整周
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    return {
      title: time.ymText(ym),
      weekdays: this.data.calendar.weekdays,
      weeks: weeks,
      hasPartial: hasPartial,
    };
  },

  /** 当天日期（YYYY-MM-DD），用于判断未来日期（防月末跨界） */
  ymOfToday() {
    const n = time.now();
    return n.ym + '-' + n.ymd.slice(8, 10);
  },

  /** 图例：该月实际出现过的班次颜色说明 */
  buildLegend(dayShift) {
    const seen = {};
    Object.keys(dayShift).forEach((date) => {
      const s = dayShift[date];
      if (s) seen[s] = shiftUtil.themeOf(s);
    });
    // 固定顺序：白班、中班、夜班
    return ['白班', '中班', '夜班']
      .filter((name) => seen[name])
      .map((name) => ({ name: name, theme: seen[name] }));
  },

  /* ---------------- 当天明细 ---------------- */

  /** 点击月历某天：弹出当天出勤详情（可编辑 / 删除 / 补记） */
  onDayTap(e) {
    const date = e.currentTarget.dataset.date;
    if (!date) return;
    this.openDaySheet(date);
  },

  /* ---------------- 月份切换 ---------------- */

  shiftMonth(ym, delta) {
    const p = String(ym).split('-');
    const d = new Date(Number(p[0]), Number(p[1]) - 1 + delta, 1);
    return d.getFullYear() + '-' + time.pad2(d.getMonth() + 1);
  },

  onPrevMonth() {
    this.load(this.shiftMonth(this.data.ym, -1));
  },

  onNextMonth() {
    if (!this.data.canNext) {
      toast('已经是当前月份');
      return;
    }
    this.load(this.shiftMonth(this.data.ym, 1));
  },

  onMonthChange(e) {
    const ym = String(e.detail.value || '');
    if (!ym) return;
    if (ym > time.currentYm()) {
      toast('不能查看未来月份');
      return;
    }
    this.load(ym);
  },

  onShareAppMessage() {
    return {
      title: '记工时 · 查看月度出勤汇总',
      path: '/pages/month/month',
      imageUrl: '/assets/share-cover.jpg',
    };
  },
};

Page(Object.assign(pageConfig, daySheet.methods));
