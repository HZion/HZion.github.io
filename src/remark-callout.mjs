// 인용문 첫 줄이 [!NOTE] / [!TIP] / [!WARNING] / [!DANGER] 이면 안내 박스로 바꿈
//   > [!TIP]
//   > 이렇게 쓰면 팁 박스가 됩니다.
const KINDS = ['note', 'tip', 'warning', 'danger'];

export default function remarkCallout() {
  return (tree) => {
    const walk = (node) => {
      if (node.type === 'blockquote') {
        const first = node.children?.[0];
        const text = first?.type === 'paragraph' ? first.children?.[0] : null;
        const m = text?.type === 'text' && text.value.match(/^\[!(\w+)\][ \t]*\n?/);
        if (m && KINDS.includes(m[1].toLowerCase())) {
          text.value = text.value.slice(m[0].length);
          node.data = { ...node.data, hProperties: { className: ['callout', `callout-${m[1].toLowerCase()}`] } };
        }
      }
      node.children?.forEach(walk);
    };
    walk(tree);
  };
}
