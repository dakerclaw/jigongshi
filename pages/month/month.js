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
const { toast, setTabBarHidden } = require('../../utils/ui.js');
const daySheet = require('../../utils/day-sheet.js');

const pageConfig = {
  data: {
    ym: '',
    ymText: '',
    currentYm: '',
    canNext: false,
    rows: [],
    totalHours: 0,
    totalUnits: '0.00',
    workDays: 0,

    // 当天明细 / 补记 / 单条编辑（列名与 utils/day-sheet.js 共用，勿改名）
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

  /** 载入某月数据（出勤明细展示整月每一天，无记录的天班次显示「无」） */
  load(ym) {
    const currentYm = time.currentYm();
    let month = String(ym || currentYm);
    if (month > currentYm) month = currentYm; // 防御：不再展示未来月份

    const list = store.getRecordsByMonth(month);
    const dayMap = stats.buildDayMap(list);
    const sum = stats.summarize(list);

    const p = month.split('-');
    const daysInMonth = new Date(Number(p[0]), Number(p[1]), 0).getDate();

    // 未到的日期不显示：当月只显示到今天，未来月份整月不显示
    const now = new Date();
    const nowYm = now.getFullYear() + '-' + time.pad2(now.getMonth() + 1);
    let lastDay = daysInMonth;
    if (month === nowYm) {
      lastDay = now.getDate();
    } else if (month > nowYm) {
      lastDay = 0;
    }

    const rows = [];
    for (let d = lastDay; d >= 1; d--) {
      const date = p[0] + '-' + p[1] + '-' + time.pad2(d);
      const it = dayMap[date];
      const base = {
        date: date,
        md: time.mdText(date),
        week: time.weekOf(date),
      };
      if (it) {
        rows.push(
          Object.assign(base, {
            hours: it.hours,
            units: time.hoursToUnits(it.hours).toFixed(2),
            shiftList: it.shifts.map((s) => ({ name: s, theme: shiftUtil.themeOf(s) })),
          }),
        );
      } else {
        rows.push(
          Object.assign(base, {
            hours: 0,
            units: '0.00',
            shiftList: [],
          }),
        );
      }
    }

    this.setData({
      ym: month,
      ymText: time.ymText(month),
      currentYm: currentYm,
      canNext: month < currentYm,
      rows: rows,
      totalHours: sum.totalHours,
      totalUnits: sum.totalUnits.toFixed(2),
      workDays: sum.workDays,
    });
  },

  /* ---------------- 当天明细 ---------------- */

  onRowTap(e) {
    this.openDaySheet(e.currentTarget.dataset.date);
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
