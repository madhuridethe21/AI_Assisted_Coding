import { render, screen } from '@testing-library/react';
import User from './User';

test('renders user name', () => {
  render(<User name="John Doe" />);
  const userNameElement = screen.getByTextId('user-card-name');
  expect(userNameElement).toHaveTextContent('John Doe');
});