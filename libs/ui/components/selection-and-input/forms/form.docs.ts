import type { ElementPageDocs } from '@creativo/ui/docs';

export const DOCS: ElementPageDocs = {
  path: '/controls/form',
  title: 'Form',
  elements: ['uiForm'],
  overview:
    '`uiForm` goes on the native `<form>`, never on a wrapper, and keeps everything the form already does: submit, reset, validation. What it adds is a place: the fields, toggles and pickers written in it read `form` where they stand and take their form look — a text field plain, a picker or a date its small trailing value — with nothing written on them. Labels and errors stay bound to their fields as before.',
  practices: [
    {
      rule: 'Put it on the form itself.',
      reason:
        'The form is already the element that submits and resets; a wrapper around it would be a second element saying the same thing. SwiftUI’s `Form` is one container too.',
    },
    {
      rule: 'Write nothing for a field’s look inside it.',
      reason:
        'Each field takes its form look from its own table. A style or a size written on it wins, and the lint (`creativo/contextual-defaults`) reports one that says what the form already gives.',
    },
    {
      rule: 'Group rows with a list group, as anywhere.',
      reason:
        'The rows a form groups are `ui-list-group` and `ui-list-row`; a field in a row reads the row, which is nearer than the form.',
    },
  ],
  examples: [
    {
      id: 'usage',
      title: 'Usage',
      about:
        'A native form with three fields and nothing written for their look: the text field draws plain, as a form row’s field does, and the value fields read their small size. Outside the form the same markup draws the bordered field.',
    },
  ],
  contexts: {
    example: 'what-it-gives',
    gives: true,
    about:
      'Read from DI inside a real form: the `form` context, and what each element takes there from its own table. A text field draws plain, a value field its small trailing size, a section header the list label; a switch is drawn as it is anywhere.',
  },
};
