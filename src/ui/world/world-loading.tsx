/** 页面代码与地图素材加载共用，确保两个阶段的提示保持同一位置。 */
export function WorldLoading({ failed = false }: { readonly failed?: boolean }) {
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-[#ded6b6] px-6 text-center font-display text-xl text-[#354f43]"
      role={failed ? 'alert' : 'status'}
    >
      {failed ? '地图素材加载失败，请刷新重试。' : '正在展开山河画卷…'}
    </div>
  )
}
