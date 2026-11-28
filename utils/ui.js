/* ------------------------------------------------------------------
 * 出勤轻松记 · 微信小程序
 * 版权所有 © 2026 dakerclaw，保留所有权利。
 * 本文件属专有软件，未经授权不得复制、修改、分发或用于商业用途。
 * 详见项目根目录 LICENSE 文件。
 * ------------------------------------------------------------------ */

/**
 * 通用 UI 提示封装
 * 替代原 TDesign 的 t-toast / t-dialog（已彻底移除依赖）
 *
 * 注意：wx.showToast 的 title 会按容器宽度自动折行，\n 不生效，
 * 需要精确控制换行位置时用 toastLines（自绘提示，样式见 pages/month/month.wxss）。
 */

/* ---------------- 自绘两行提示（可精确控制换行） ---------------- */

let toastLinesTimer = null;

/** 显示多行提示：按数组逐行显示，到时间自动隐藏（不受页面销毁影响，到点即隐藏） */
function toastLines(target, lines, duration) {
  if (!target || typeof target.setData !== 'function') return;
  if (toastLinesTimer) {
    clearTimeout(toastLinesTimer);
    toastLinesTimer = null;
  }
  target.setData({ 'toastLines.lines': lines || [], 'toastLines.visible': true });
  const ms = Number(duration) > 0 ? Number(duration) : 2000;
  toastLinesTimer = setTimeout(() => {
    toastLinesTimer = null;
    target.setData({ 'toastLines.visible': false });
  }, ms);
}

function toast(message) {
  wx.showToast({ title: message, icon: 'none', duration: 2000 });
}


function confirmDialog({ title, content, confirmText, cancelText, showCancel, onConfirm }) {
  wx.showModal({
    title: title,
    content: content,
    confirmText: confirmText || '确定',
    cancelText: cancelText || '取消',
    showCancel: showCancel !== false,
    success: (res) => {
      if (res.confirm && onConfirm) onConfirm();
    },
  });
}

/** 隐藏/显示自定义 tabBar（弹层打开时避免误触） */
function setTabBarHidden(page, hidden) {
  if (!page || typeof page.getTabBar !== 'function') return;
  const bar = page.getTabBar();
  if (bar && typeof bar.setData === 'function') {
    bar.setData({ hidden: !!hidden });
  }
}

/** 轻触反馈：失败也不影响业务 */
function haptic() {
  try {
    if (wx.vibrateShort) wx.vibrateShort({ type: 'light' });
  } catch (e) {
    // 部分机型/版本不支持，忽略
  }
}

/**
 * 写剪贴板并立即关掉微信自带的「内容已复制」提示
 * 微信会在 setClipboardData 成功后自动弹一条系统提示且无法关闭，
 * 这里成功回调里立刻 hideToast 把它压掉，由调用方自己给更明确的提示。
 */
function setClipboardSilently(data, options) {
  const opts = options || {};
  wx.setClipboardData({
    data: data,
    success: () => {
      if (wx.hideToast) {
        try {
          wx.hideToast();
        } catch (e) {
          // 忽略：部分环境不支持 hideToast
        }
      }
      if (opts.success) opts.success();
    },
    fail: opts.fail,
    complete: opts.complete,
  });
}

module.exports = { toast, toastLines, setClipboardSilently, confirmDialog, setTabBarHidden, haptic };
