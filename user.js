import './user.css';
function User({ name, avatarUrl }) {
  return (
    <div className="user-card">
      <img src={avatarUrl} alt={name} />
      <h3 id="user-card-name">{name}</h3>
    </div>
  );
}
