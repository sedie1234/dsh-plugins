export const inject = ['systemPrompt', 'skills'];

const style = String.raw`For math in chat replies, use DSH LaTeX: $...$ inline, and $$ on separate lines around long equations or matrices. Prefer stacked fractions like $d_k=\frac{d_{\mathrm{model}}}{h}$ over slash division. Use \sqrt{}, subscripts and superscripts as appropriate. Keep prose outside math. Do not wrap rendered math in backticks. Preserve code, paths, URLs, units, literal quotes and explicitly requested formats.`;

export function apply(ctx) {
  ctx.effect(() => ctx.systemPrompt.section({
    name: 'chat-math', order: ctx.systemPrompt.getSectionOrder('TOOLS_SDK'),
    text: style, interpolate: false,
  }), 'chat-math: reply style');

  ctx.effect(() => ctx.skills.register({
    name: 'chat-math', source: 'runtime',
    description: 'Restate a formula or a previous answer as readable LaTeX in chat.',
    whenToUse: 'The user requests reformatting mathematical notation or invokes /chat-math.',
    invocation: { userInvocable: true, modelInvocable: true },
    content: style + '\n' + String.raw`Reformat the requested formula in a new reply, without solving or changing its meaning unless asked. If no formula is given, use the most recent relevant one; ask if unclear. Respect grouping: (a+b)/c becomes $\frac{a+b}{c}$ but a+b/c becomes $a+\frac{b}{c}$. Ask before interpreting ambiguous notation. For multiline derivations use aligned inside display math. Check braces and delimiters before sending.`,
  }), 'chat-math: reformat skill');
}
