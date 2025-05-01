---
layout: minimal
title: CITA Memebrs
---

# Our Team

We are a diverse group of researchers dedicated to [ Briefly describe the lab's research focus ].

<div class="members-grid">
  {% for member in site.data.members %}
  <div class="member-card">
    <a href="{{ member.url | relative_url }}">
      <div class="member-image">
        <img src="{{ member.image | relative_url }}" alt="{{ member.name }}" />
      </div>
      <div class="member-info">
        <h3>{{ member.name }}</h3>
        <p>{{ member.title }}</p>
        <p>{{ member.bio }}</p>
      </div>
    </a>
  </div>
  {% endfor %}
</div>

<style>
.members-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); /* Responsive grid layout */
  gap: 20px;
  margin-top: 20px;
}

.member-card {
  background-color: #f9f9f9; /* Light background */
  padding: 15px;
  border-radius: 8px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1); /* Subtle shadow */
  transition: transform 0.2s ease-in-out, box-shadow 0.2s ease-in-out; /* Smooth transition */
  text-align: center; /* Center align image and text */
}

.member-card:hover {
  transform: translateY(-5px); /* Slight lift on hover */
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1); /* Increased shadow on hover*/
}

.member-card a {
  text-decoration: none; /* Remove underline from link */
  color: inherit; /* Inherit text color from parent */
}


.member-image {
  width: 150px; /* Fixed image size */
  height: 150px;
  border-radius: 50%; /* Make it a circle */
  overflow: hidden;      /* Ensure image doesn't overflow */
  margin: 0 auto 10px; /* Center image and add some margin below */
  border: 2px solid #ddd; /* Add a border */
  display: flex; /* For centering the image *within* the circle */
  align-items: center;
  justify-content: center;
}

.member-image img {
  width: 100%; /* Make image fill the circle */
  height: 100%;
  object-fit: cover;  /* Maintain image aspect ratio and cover the entire circle */
}

.member-info {
  text-align: center;
}

.member-info h3 {
  font-size: 1.2em; /* Reduced heading size */
  margin-bottom: 5px;
  color: #333;
}
.member-info p{
    font-size: 0.9em;
    color: #555;
    margin-bottom: 5px;
}

/* Responsive adjustments for smaller screens */
@media (max-width: 768px) {
  .members-grid {
    grid-template-columns: 1fr; /* Single column on small screens */
  }
  .member-card {
    padding: 10px;
  }
  .member-image {
    width: 120px;
    height: 120px;
  }
}
</style>



